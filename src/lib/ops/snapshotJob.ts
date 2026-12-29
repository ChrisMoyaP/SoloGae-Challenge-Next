import { getEventPhase, getEventSnapshotDateRange, toEventDateString, type EventConfig } from "@/constants/events"
import { accountRouteHost, matchHostForMatchId, matchRouteHost, platformHost, resolvePlatform } from "@/constants/regions"
import { drawEventKey } from "@/lib/challenges"
import { DeadlineReachedError, RiotAuthError, type RiotClient, type RiotClientStats } from "@/lib/ingest/riotClient"
import { invalidateServerCache } from "@/lib/serverCache"
import type { SnapshotSyncError } from "@/lib/syncStatus"
import type { SoloQSnapshot } from "@/types/Closure"
import type { BaselineRecord, JobOutcome } from "@/types/Ops"
import { calcRankValue } from "@/utils/calcRankValue"
import { decideBaseline, isRetryable, type BaselineObservationResult } from "./baseline"
import type { OpsParticipant, OpsRepository } from "./repository"
import { slotIso } from "./slots"
import { RANK_STALE_MS, loadStoredRanks, saveRank } from "@/lib/ingest/liveDetection"

/**
 * RF-C7-03 / RF-C7-04 — Trabajo de snapshot (cada 30 min con el Worker).
 *
 * Por participante activo (en serie, con el cliente limitado y su deadline):
 *  1. Lee league-v4 (reutiliza el PUUID; RF-79: un PUUID rechazado con 400 se verifica una vez).
 *  2. rank_snapshots: comportamiento diario SIN CAMBIOS (último valor del día; el día de inicio no
 *     se sobrescribe). Lo leen los gráficos existentes.
 *  3. rank_snapshot_captures: una fila por franja de 30 min (UNIQUE participant_id, slot). Una
 *     segunda ejecución en la misma franja no duplica. No se inventan franjas omitidas.
 *  4. Línea base (mientras no esté aprobada): intenta solo pendientes y errores.
 * Solo en fase activa. Al agotar el tiempo responde `incomplete` con los pendientes; ante 401/403
 * aborta (`aborted: riot_key_invalid`).
 */
export const SOLOQ_QUEUE = 420

export interface SnapshotJobReport {
  status: "ok" | "skipped"
  phase: "before" | "active" | "finished"
  message?: string
  snapshotDate?: string
  slot?: string
  baselineDay?: boolean
  total: number
  /** Ciclo 9: rangos tomados de la ingesta (sin consultar Riot). */
  reusedRanks?: number
  saved: number
  keptBaseline: number
  unranked: number
  failed: number
  captures: { inserted: number; duplicates: number }
  baseline: { active: boolean; attempted: number; captured: number; needsReview: number; errors: number; pendingAfter: number } | null
  pending: string[]
  incomplete: boolean
  aborted?: "riot_key_invalid"
  errors: string[]
  durationMs: number
  riot?: RiotClientStats
}

export interface SnapshotJobOptions {
  cfg: EventConfig
  nowMs: number
  riot: RiotClient
  repo: OpsRepository
  clock?: () => number
}

class RiotStatusError extends Error {
  constructor(public readonly status: number) {
    super(`Riot respondió ${status}`)
  }
}

async function resolvePuuid(riot: RiotClient, p: OpsParticipant): Promise<string | null> {
  const res = await riot.get(
    `${accountRouteHost(resolvePlatform(p.region))}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(p.gameName)}/${encodeURIComponent(p.tagLine)}`,
  )
  if (!res.ok) return null
  const body = (await res.json().catch(() => null)) as { puuid?: unknown } | null
  return typeof body?.puuid === "string" && body.puuid ? body.puuid : null
}

interface LeagueEntry {
  queueType: string
  tier: string
  rank: string
  leaguePoints: number
  wins: number
  losses: number
}

async function readSoloQ(riot: RiotClient, puuid: string, p: OpsParticipant): Promise<{ soloQ: SoloQSnapshot | null; puuid: string }> {
  const platform = resolvePlatform(p.region)
  const fetchEntries = async (id: string) => riot.get(`${platformHost(platform)}/lol/league/v4/entries/by-puuid/${encodeURIComponent(id)}`)
  let res = await fetchEntries(puuid)
  let current = puuid
  if (res.status === 400) {
    // RF-79: PUUID cifrado con otra clave → se verifica UNA vez por Riot ID.
    const resolved = await resolvePuuid(riot, p)
    if (!resolved) throw new RiotStatusError(400)
    current = resolved
    res = await fetchEntries(resolved)
  }
  if (!res.ok) throw new RiotStatusError(res.status)
  const entries = (await res.json().catch(() => null)) as LeagueEntry[] | null
  if (!Array.isArray(entries)) throw new RiotStatusError(502)
  const solo = entries.find((e) => e.queueType === "RANKED_SOLO_5x5")
  return { puuid: current, soloQ: solo ? { tier: solo.tier, rank: solo.rank, lp: solo.leaguePoints, wins: solo.wins, losses: solo.losses } : null }
}

async function observeBaseline(riot: RiotClient, puuid: string, p: OpsParticipant, startMs: number, soloQ: SoloQSnapshot | null): Promise<BaselineObservationResult> {
  const platform = resolvePlatform(p.region)
  const id = encodeURIComponent(puuid)
  const startSec = Math.floor(startMs / 1000)
  const list = async (qs: string) => {
    const res = await riot.get(`${matchRouteHost(platform)}/lol/match/v5/matches/by-puuid/${id}/ids?queue=${SOLOQ_QUEUE}&${qs}`)
    if (!res.ok) throw new RiotStatusError(res.status)
    const ids = (await res.json().catch(() => null)) as unknown
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string")) throw new RiotStatusError(502)
    return ids as string[]
  }
  try {
    const since = await list(`startTime=${startSec}&count=5`)
    let lastPreStartMatchEndMs: number | null = null
    if (since.length === 0) {
      const before = await list(`endTime=${startSec}&count=1`)
      if (before[0]) {
        const res = await riot.get(`${matchHostForMatchId(before[0], platform)}/lol/match/v5/matches/${encodeURIComponent(before[0])}`)
        if (!res.ok) throw new RiotStatusError(res.status)
        const detail = (await res.json().catch(() => null)) as { info?: { gameStartTimestamp?: number; gameEndTimestamp?: number; gameDuration?: number } } | null
        const gs = Number(detail?.info?.gameStartTimestamp ?? 0)
        const end = Number(detail?.info?.gameEndTimestamp ?? 0) || (gs > 0 ? gs + Number(detail?.info?.gameDuration ?? 0) * 1000 : 0)
        lastPreStartMatchEndMs = end > 0 ? end : null
      }
    }
    return { ok: true, soloQ, matchesSinceStart: since.length, lastPreStartMatchEndMs }
  } catch (err) {
    if (err instanceof DeadlineReachedError || err instanceof RiotAuthError) throw err
    return { ok: false, reason: err instanceof RiotStatusError ? err.message : "error de red" }
  }
}

export async function runSnapshotJob({ cfg, nowMs, riot, repo, clock = Date.now }: SnapshotJobOptions): Promise<SnapshotJobReport> {
  const startedAt = clock()
  const phase = getEventPhase(nowMs, cfg)
  const report: SnapshotJobReport = {
    status: "ok", phase, total: 0, saved: 0, keptBaseline: 0, unranked: 0, failed: 0,
    captures: { inserted: 0, duplicates: 0 }, baseline: null, pending: [], incomplete: false, errors: [], durationMs: 0,
  }
  if (phase !== "active") {
    report.status = "skipped"
    report.message = phase === "before"
      ? "El torneo aún no comienza: no se registran snapshots."
      : "El torneo terminó: no se registran snapshots posteriores al fin."
    report.durationMs = clock() - startedAt
    return report
  }

  const eventKey = drawEventKey(cfg)
  const snapshotDate = toEventDateString(new Date(nowMs))
  const slot = slotIso(nowMs)
  const isBaselineDay = snapshotDate === getEventSnapshotDateRange(cfg).from
  report.snapshotDate = snapshotDate
  report.slot = slot
  report.baselineDay = isBaselineDay

  const participants = await repo.listActiveParticipants()
  report.total = participants.length

  // Línea base: activa hasta que la organización la apruebe (todas las filas bloqueadas).
  let baselines = new Map<string, BaselineRecord>()
  let baselineActive = false
  try {
    const list = await repo.listBaselines(eventKey)
    baselines = new Map(list.map((b) => [b.participantId, b]))
    baselineActive = participants.some((p) => !baselines.get(p.id)?.locked)
  } catch (err) {
    console.warn("[snapshot-job] Línea base no disponible (¿migración sin aplicar?)", err instanceof Error ? err.name : "desconocido")
  }
  const baseline = { active: baselineActive, attempted: 0, captured: 0, needsReview: 0, errors: 0, pendingAfter: 0 }
  report.baseline = baseline

  const sync: { participantId: string; atIso: string; error: SnapshotSyncError | null; baselineStatus: string | null }[] = []
  // Ciclo 9: rangos frescos guardados por la ingesta (la línea base siempre consulta Riot).
  const storedRanks = await loadStoredRanks().catch(() => null)
  report.reusedRanks = 0

  for (let i = 0; i < participants.length; i++) {
    const p = participants[i]
    const attemptIso = new Date(clock()).toISOString()
    let syncError: SnapshotSyncError | null = null
    let baselineStatus: string | null = null
    try {
      let puuid = p.puuid
      if (!puuid) {
        puuid = await resolvePuuid(riot, p)
        if (!puuid) {
          report.failed++
          report.errors.push(`${p.alias}: no se pudo resolver el PUUID`)
          sync.push({ participantId: p.id, atIso: attemptIso, error: "puuid_unresolved", baselineStatus: null })
          continue
        }
        await repo.savePuuid(p.id, puuid)
      }
      // Ciclo 9: `obtainedAtMs` = cuándo se obtuvo el dato de Riot (no la hora del snapshot si se reutiliza).
      let read: { soloQ: SoloQSnapshot | null; puuid: string; obtainedAtMs?: number }
      try {
        const stored = storedRanks?.get(p.id)
        const needsBaseline = baselineActive && !baselines.get(p.id)?.locked
        if (stored && !needsBaseline && nowMs - stored.checkedAtMs < RANK_STALE_MS) {
          read = { puuid, soloQ: stored.soloQ, obtainedAtMs: stored.checkedAtMs }
          report.reusedRanks++
        } else {
          read = await readSoloQ(riot, puuid, p)
          if (storedRanks) await saveRank(p.id, read.soloQ, clock()).catch(() => undefined)
        }
      } catch (err) {
        if (err instanceof RiotStatusError) {
          report.failed++
          report.errors.push(`${p.alias}: Riot no entregó el rango (${err.message})`)
          sync.push({ participantId: p.id, atIso: attemptIso, error: "riot_failed", baselineStatus: null })
          continue
        }
        throw err
      }
      if (read.puuid !== puuid) await repo.savePuuid(p.id, read.puuid)
      // captured_at conserva la fecha real de obtención: un rango reutilizado no figura como consulta nueva.
      const captureMs = read.obtainedAtMs ?? clock()
      const soloQ = read.soloQ

      if (soloQ) {
        const rankValue = calcRankValue(soloQ.tier, soloQ.rank, soloQ.lp)
        const daily = await repo.writeDailySnapshot({ participantId: p.id, date: snapshotDate, tier: soloQ.tier, rank: soloQ.rank, lp: soloQ.lp, rankValue, keepExisting: isBaselineDay })
        if (daily === "saved") report.saved++
        else report.keptBaseline++
        const inserted = await repo.saveCapture({
          participantId: p.id, eventKey, slot, capturedAt: new Date(captureMs).toISOString(), tier: soloQ.tier, rank: soloQ.rank,
          lp: soloQ.lp, rankValue, wins: soloQ.wins, losses: soloQ.losses,
        })
        if (inserted) report.captures.inserted++
        else report.captures.duplicates++
      } else {
        report.unranked++
        syncError = "unranked"
      }

      const previous = baselines.get(p.id)
      if (baselineActive && isRetryable(previous)) {
        baseline.attempted++
        const obs = await observeBaseline(riot, read.puuid, p, cfg.start.getTime(), soloQ)
        const next = decideBaseline({ eventKey, participantId: p.id, startMs: cfg.start.getTime(), captureMs, previous, result: obs })
        if (next) {
          await repo.saveBaseline(next)
          baselines.set(p.id, next)
          if (next.status === "captured") baseline.captured++
          else if (next.status === "needs_review") baseline.needsReview++
          else baseline.errors++
        }
      }
      baselineStatus = baselines.get(p.id)?.status ?? null
      sync.push({ participantId: p.id, atIso: attemptIso, error: syncError, baselineStatus })
    } catch (err) {
      if (err instanceof DeadlineReachedError) {
        report.incomplete = true
        report.pending = participants.slice(i).map((x) => x.alias)
        break
      }
      if (err instanceof RiotAuthError) {
        report.aborted = "riot_key_invalid"
        report.incomplete = true
        report.pending = participants.slice(i).map((x) => x.alias)
        report.errors.push("Riot rechazó la clave de API (inválida o expirada): ejecución abortada.")
        break
      }
      report.failed++
      console.error("[snapshot-job] Error procesando participante", err instanceof Error ? err.name : "desconocido")
      report.errors.push(`${p.alias}: error al guardar el snapshot`)
      sync.push({ participantId: p.id, atIso: attemptIso, error: "save_failed", baselineStatus: null })
    }
  }

  if (baselineActive) baseline.pendingAfter = participants.filter((p) => isRetryable(baselines.get(p.id))).length
  await repo.recordSnapshotSync(sync)
  if (report.saved > 0) invalidateServerCache("api:")
  report.riot = riot.stats?.()
  report.durationMs = clock() - startedAt
  return report
}

/** Resultado registrable de un snapshot (scheduled_job_runs). */
export function snapshotOutcome(r: SnapshotJobReport): JobOutcome {
  const summary = {
    status: r.status, phase: r.phase, slot: r.slot ?? null, total: r.total, saved: r.saved, keptBaseline: r.keptBaseline,
    unranked: r.unranked, failed: r.failed, captures: r.captures, baseline: r.baseline, pendingParticipants: r.pending.length,
    durationMs: r.durationMs, riot: r.riot ?? null, reusedRanks: r.reusedRanks ?? 0,
  }
  if (r.aborted) return { status: "failed", errorCode: "riot_key_invalid", summary }
  if (r.incomplete) return { status: "incomplete", errorCode: "deadline", summary }
  if (r.failed > 0) return { status: "incomplete", errorCode: "partial", summary }
  return { status: "success", errorCode: null, summary }
}
