import type { EventConfig } from "@/constants/events"
import { resolvePlatform } from "@/constants/regions"
import sql from "@/lib/db"
import { drawEventKey } from "@/lib/challenges"
import { createRiotClient, type RiotClient } from "@/lib/ingest/riotClient"
import { invalidateServerCache, withServerCache } from "@/lib/serverCache"
import { isDemoMode, isMockServerEnabled } from "@/mock/guard"
import { mockClosureRepository } from "@/mock/server/closureStore"
import { resolveClosurePool } from "@/lib/ops/pool"
import type { ClosurePool, FinalStanding, PublicClosure, SoloQSnapshot, StandingStatus } from "@/types/Closure"
import { decideCapture } from "./capture"
import { sqlClosureRepository, type ClosureParticipant, type ClosureRepository, type FrozenResults, type StoredResults } from "./repository"
import { computeFinalResults, resultsHash } from "./results"
import { observeParticipant } from "./riot"

/**
 * RF-C6-14 / RF-C6-15 — Procedimiento de cierre (decisión D2: manual, protegido, idempotente y
 * recuperable). Lo ejecuta la organización con app/api/admin/closure (o el panel de simulación):
 *
 *   1. capture  → registra el rango de cada participante (dos lecturas idénticas). Repetible:
 *                 nunca modifica una captura definitiva; si se corta por tiempo, se continúa.
 *   2. resolve  → la organización registra con evidencia el rango de un caso en revisión.
 *   3. approve  → calcula los ganadores en el servidor y los persiste; desde ahí el ranking y las
 *                 estadísticas quedan congelados. Repetir la aprobación devuelve lo ya aprobado.
 */
export class ClosureError extends Error {
  constructor(public readonly status: number, message: string, public readonly details?: unknown) {
    super(message)
    this.name = "ClosureError"
  }
}

const OPEN: PublicClosure = { status: "open", approvedAt: null, pool: null }
const isFinal = (s: FinalStanding | undefined) => s?.status === "captured" || s?.status === "manual"

let repositoryOverride: ClosureRepository | null | undefined
/** Solo pruebas. `undefined` vuelve a la selección normal. */
export function setClosureRepositoryForTests(repo: ClosureRepository | null | undefined) {
  repositoryOverride = repo
}

/**
 * Repositorio según el entorno: Neon (producción o rama aislada), memoria (simulación) o ninguno
 * (DEMO: sin cierre, decisión D10).
 */
export function getClosureRepository(): ClosureRepository | null {
  if (repositoryOverride !== undefined) return repositoryOverride
  if (isDemoMode()) return null
  if (isMockServerEnabled()) return mockClosureRepository()
  return sqlClosureRepository(sql as unknown as Parameters<typeof sqlClosureRepository>[0])
}

export const closureEventKey = drawEventKey

export interface ClosureState {
  eventKey: string
  record: Awaited<ReturnType<ClosureRepository["getClosure"]>>
  participants: ClosureParticipant[]
  standings: Map<string, FinalStanding>
  complete: boolean
}

async function readState(repo: ClosureRepository, cfg: EventConfig): Promise<ClosureState> {
  const eventKey = closureEventKey(cfg)
  const record = await repo.getClosure(eventKey)
  if (!record) return { eventKey, record, participants: [], standings: new Map(), complete: false }
  const [participants, list] = await Promise.all([repo.listParticipants(), repo.listStandings(eventKey)])
  const standings = new Map(list.map((s) => [s.participantId, s]))
  const complete = participants.length > 0 && participants.every((p) => isFinal(standings.get(p.id)))
  return { eventKey, record, participants, standings, complete }
}

const CACHE_PREFIX = "closure:"

/** Estado del cierre para las rutas públicas (caché corta). Sin tablas migradas → "open". */
async function publicState(cfg: EventConfig): Promise<{ closure: PublicClosure; frozen: Map<string, SoloQSnapshot | null> | null; results: FrozenResults | null }> {
  const empty = { closure: OPEN, frozen: null, results: null }
  const repo = getClosureRepository()
  if (!repo || Date.now() < cfg.end.getTime()) return empty
  try {
    return await withServerCache(`${CACHE_PREFIX}${closureEventKey(cfg)}`, 30, async () => {
      const state = await readState(repo, cfg)
      if (!state.record) return empty
      if (state.record.status === "approved") {
        const stored = await repo.getResults(state.eventKey)
        if (!stored) return { closure: { status: "capturing", approvedAt: null, pool: null }, frozen: null, results: null }
        const { participants, basis } = stored.payload.pool
        return { closure: { status: "approved", approvedAt: state.record.approvedAt, pool: { participants, basis } }, frozen: null, results: stored.payload }
      }
      if (!state.complete) return { closure: { status: "capturing", approvedAt: null, pool: null }, frozen: null, results: null }
      const frozen = new Map([...state.standings].map(([id, s]) => [id, s.soloQ]))
      return { closure: { status: "captured", approvedAt: null, pool: null }, frozen, results: null }
    })
  } catch (err) {
    // 42P01 (tablas del cierre sin migrar) u otro error: el sitio sigue funcionando sin cierre.
    console.error("[closure] No se pudo leer el estado del cierre", err instanceof Error ? err.name : "desconocido")
    return empty
  }
}

export async function getPublicClosure(cfg: EventConfig): Promise<PublicClosure> {
  return (await publicState(cfg)).closure
}

/** Resultados persistidos (solo con el cierre aprobado). */
export async function getFrozenResults(cfg: EventConfig): Promise<FrozenResults | null> {
  return (await publicState(cfg)).results
}

/** Rango definitivo capturado de todos los participantes (cierre "captured", aún sin aprobar). */
export async function getCapturedStandings(cfg: EventConfig): Promise<Map<string, SoloQSnapshot | null> | null> {
  return (await publicState(cfg)).frozen
}

function invalidate() {
  invalidateServerCache(CACHE_PREFIX)
  invalidateServerCache("api:")
}

// ─────────────────────────────── Resumen administrativo ───────────────────────────────

export interface ClosureSummary {
  eventKey: string
  status: PublicClosure["status"]
  approvedAt: string | null
  complete: boolean
  counts: Record<StandingStatus | "missing", number>
  /** Participantes sin rango definitivo (alias público, estado y motivo; sin PUUID ni evidencias). */
  pending: { alias: string; gameName: string; tagLine: string; status: StandingStatus | "missing"; reason: string | null }[]
  standings: { alias: string; gameName: string; tagLine: string; status: StandingStatus | "missing"; soloQ: SoloQSnapshot | null; capturedAt: string | null }[]
}

function summarize(state: ClosureState): ClosureSummary {
  const counts: ClosureSummary["counts"] = { observed: 0, pending_game: 0, captured: 0, needs_review: 0, error: 0, manual: 0, missing: 0 }
  const pending: ClosureSummary["pending"] = []
  const standings: ClosureSummary["standings"] = []
  for (const p of state.participants) {
    const s = state.standings.get(p.id)
    const status = s?.status ?? "missing"
    counts[status]++
    standings.push({ alias: p.alias, gameName: p.gameName, tagLine: p.tagLine, status, soloQ: s?.soloQ ?? null, capturedAt: s?.capturedAt ?? null })
    if (!isFinal(s)) pending.push({ alias: p.alias, gameName: p.gameName, tagLine: p.tagLine, status, reason: s?.reason ?? null })
  }
  const status: PublicClosure["status"] = !state.record ? "open" : state.record.status === "approved" ? "approved" : state.complete ? "captured" : "capturing"
  return { eventKey: state.eventKey, status, approvedAt: state.record?.approvedAt ?? null, complete: state.complete, counts, pending, standings }
}

export async function getClosureSummary(repo: ClosureRepository, cfg: EventConfig): Promise<ClosureSummary> {
  return summarize(await readState(repo, cfg))
}

// ─────────────────────────────── 1. Captura ───────────────────────────────

export interface CaptureOptions {
  repo: ClosureRepository
  cfg: EventConfig
  client?: RiotClient
  now?: () => number
  /** Presupuesto de tiempo (ms epoch); al agotarse se corta y se continúa en otra ejecución. */
  deadlineMs?: number
}

export interface CaptureResult extends ClosureSummary {
  processed: number
  /** true si se cortó por tiempo antes de revisar a todos (volver a ejecutar). */
  interrupted: boolean
}

export async function runCapture(opts: CaptureOptions): Promise<CaptureResult> {
  const now = opts.now ?? Date.now
  const endMs = opts.cfg.end.getTime()
  if (now() < endMs) throw new ClosureError(409, "El torneo aún no termina: la captura comienza después del cierre oficial.")
  const eventKey = closureEventKey(opts.cfg)
  const existing = await opts.repo.getClosure(eventKey)
  if (existing?.status === "approved") throw new ClosureError(409, "El cierre ya fue aprobado: el ranking está congelado.")
  await opts.repo.startClosure(eventKey, opts.cfg.end.toISOString())

  const deadlineMs = opts.deadlineMs ?? now() + 50_000
  const client = opts.client ?? createRiotClient({ deadlineMs, now, minIntervalMs: isMockServerEnabled() ? 0 : undefined })
  let state = await readState(opts.repo, opts.cfg)
  let processed = 0
  let interrupted = false
  for (const p of state.participants) {
    const previous = state.standings.get(p.id) ?? null
    if (isFinal(previous ?? undefined)) continue
    let result
    try {
      result = await observeParticipant(client, { puuid: p.puuid, platform: resolvePlatform(p.region) }, endMs, now())
    } catch (err) {
      if (err instanceof Error && err.name === "DeadlineReachedError") {
        interrupted = true
        break
      }
      throw err
    }
    const next = decideCapture({ participantId: p.id, eventEndMs: endMs, nowMs: now(), previous, result })
    await opts.repo.saveStanding(eventKey, next)
    processed++
  }
  invalidate()
  state = await readState(opts.repo, opts.cfg)
  return { ...summarize(state), processed, interrupted }
}

// ─────────────────────────────── 2. Resolución manual ───────────────────────────────

const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"]
const DIVISIONS = ["I", "II", "III", "IV"]
const APEX = new Set(["MASTER", "GRANDMASTER", "CHALLENGER"])
export const MIN_EVIDENCE_LENGTH = 10

export interface ManualStandingInput {
  gameName: string
  tagLine: string
  /** null = la organización confirma que no tenía clasificación en SoloQ al cierre. */
  soloQ: SoloQSnapshot | null
  evidence: string
}

export function validateManualSoloQ(s: SoloQSnapshot | null): string | null {
  if (s === null) return null
  const tier = String(s.tier ?? "").toUpperCase()
  if (!TIERS.includes(tier)) return "Liga inválida."
  if (APEX.has(tier) ? s.rank !== "I" : !DIVISIONS.includes(s.rank)) return "División inválida."
  for (const [name, v, max] of [["LP", s.lp, 5000], ["victorias", s.wins, 100_000], ["derrotas", s.losses, 100_000]] as const) {
    if (!Number.isInteger(v) || v < 0 || v > max) return `Valor inválido: ${name}.`
  }
  if (!APEX.has(tier) && s.lp > 100) return "LP inválidos para esa liga."
  return null
}

export async function resolveStanding(repo: ClosureRepository, cfg: EventConfig, input: ManualStandingInput, nowMs = Date.now()): Promise<ClosureSummary> {
  const state = await readState(repo, cfg)
  if (!state.record) throw new ClosureError(409, "Primero ejecuta la captura del cierre.")
  if (state.record.status === "approved") throw new ClosureError(409, "El cierre ya fue aprobado: el ranking está congelado.")
  const evidence = input.evidence.trim()
  if (evidence.length < MIN_EVIDENCE_LENGTH) throw new ClosureError(400, `La resolución requiere evidencia (al menos ${MIN_EVIDENCE_LENGTH} caracteres).`)
  const invalid = validateManualSoloQ(input.soloQ)
  if (invalid) throw new ClosureError(400, invalid)
  const p = state.participants.find(
    (x) => x.gameName.toLowerCase() === input.gameName.trim().toLowerCase() && x.tagLine.toLowerCase() === input.tagLine.trim().toLowerCase(),
  )
  if (!p) throw new ClosureError(404, "Participante no encontrado.")
  const previous = state.standings.get(p.id)
  if (previous?.status === "captured" || previous?.status === "manual") {
    throw new ClosureError(409, "Ese participante ya tiene un rango definitivo registrado.")
  }
  const soloQ = input.soloQ ? { ...input.soloQ, tier: input.soloQ.tier.toUpperCase() } : null
  await repo.saveStanding(state.eventKey, {
    participantId: p.id, status: "manual", soloQ, lastMatchId: previous?.lastMatchId ?? null, lastMatchEnd: previous?.lastMatchEnd ?? null,
    observedAt: previous?.observedAt ?? null, capturedAt: new Date(nowMs).toISOString(),
    reason: previous?.reason ? `Resuelto por la organización (antes: ${previous.reason})` : "Resuelto por la organización", evidence,
  })
  invalidate()
  return summarize(await readState(repo, cfg))
}

// ─────────────────────────────── 3. Aprobación ───────────────────────────────

export interface ApproveOptions {
  repo: ClosureRepository
  cfg: EventConfig
  actor: string
  now?: () => number
  /** RF-C7-05: pozo a usar (por omisión, el congelado; ver resolveClosurePool). */
  pool?: ClosurePool | null
  /** Solo calcula y devuelve los resultados, sin persistir (vista previa). */
  dryRun?: boolean
}

export interface ApproveResult {
  alreadyApproved: boolean
  dryRun: boolean
  summary: ClosureSummary
  results: StoredResults | { computedAt: string; payloadHash: string; payload: FrozenResults }
}

export async function approveClosure(opts: ApproveOptions): Promise<ApproveResult> {
  const now = opts.now ?? Date.now
  const state = await readState(opts.repo, opts.cfg)
  if (!state.record) throw new ClosureError(409, "Primero ejecuta la captura del cierre.")
  if (state.record.status === "approved") {
    const stored = await opts.repo.getResults(state.eventKey)
    if (!stored) throw new ClosureError(500, "El cierre figura aprobado pero no tiene resultados guardados.")
    return { alreadyApproved: true, dryRun: false, summary: summarize(state), results: stored }
  }
  if (!state.complete) {
    throw new ClosureError(409, "Hay participantes sin rango definitivo: completa la captura o resuelve los casos en revisión.", summarize(state).pending)
  }
  const actor = opts.actor.trim().slice(0, 80)
  if (!opts.dryRun && actor.length < 2) throw new ClosureError(400, "Indica quién aprueba el cierre (campo «actor»).")

  const computedAt = new Date(now()).toISOString()
  const frozen = new Map([...state.standings].map(([id, s]) => [id, s.soloQ]))
  const pool = opts.pool !== undefined ? opts.pool : await resolveClosurePool(opts.cfg)
  const { results, allocation } = await computeFinalResults(opts.cfg, frozen, computedAt, pool)
  const unresolved = results.categories.filter((c) => c.outcome === "pending_resolution" || c.outcome === "blocked")
  const computed = { computedAt, payloadHash: resultsHash(results), payload: results }
  if (opts.dryRun) return { alreadyApproved: false, dryRun: true, summary: summarize(state), results: computed }
  if (unresolved.length > 0 || allocation.phase !== "closed") {
    throw new ClosureError(
      409,
      "Hay empates pendientes: registra antes el sorteo o la resolución administrativa (scripts/admin) y vuelve a aprobar.",
      unresolved.map((c) => c.id),
    )
  }
  // Primero los resultados y después el estado: si algo falla entre ambos, repetir completa la aprobación.
  const stored = await opts.repo.saveResults(state.eventKey, computed)
  await opts.repo.markApproved(state.eventKey, computedAt, actor)
  invalidate()
  return { alreadyApproved: false, dryRun: false, summary: summarize(await readState(opts.repo, opts.cfg)), results: stored }
}
