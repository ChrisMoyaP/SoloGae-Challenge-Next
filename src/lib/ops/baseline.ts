import { formatEventLongDateTime } from "@/constants/events"
import type { SoloQSnapshot } from "@/types/Closure"
import type { BaselineRecord, BaselineStatus } from "@/types/Ops"
import { calcRankValue } from "@/utils/calcRankValue"

/**
 * RF-C7-04 — Línea base del torneo (decisión D3), separada del cierre del ciclo 6.
 *
 * El rango "al inicio" no se puede leer en el instante exacto: se captura en la primera ejecución
 * posible después del inicio y se guarda con su hora REAL (nunca se presenta como la hora de inicio).
 *
 * Reglas (función pura):
 *  1. Una fila bloqueada (aprobada) o ya capturada no se modifica.
 *  2. Error de Riot → "error" (se reintenta en la siguiente ejecución, solo pendientes y errores).
 *  3. Partida de SoloQ (cola 420) iniciada después del inicio y antes de la captura → "needs_review":
 *     el LP leído puede no corresponder al inicio y NO se reconstruye.
 *  4. Última partida de SoloQ iniciada antes del inicio que terminó después del inicio →
 *     "needs_review" (su resultado cambió el LP después del inicio).
 *  5. En otro caso → "captured" con la hora real de la captura.
 * "needs_review" solo se resuelve a mano, con evidencia (resolveBaseline).
 */
export interface BaselineObservation {
  ok: true
  soloQ: SoloQSnapshot | null
  /** Partidas SoloQ iniciadas en [inicio, captura). */
  matchesSinceStart: number
  /** Fin de la última partida SoloQ iniciada antes del inicio (ms) o null si no hay. */
  lastPreStartMatchEndMs: number | null
}

export type BaselineObservationResult = BaselineObservation | { ok: false; reason: string }

export const MIN_BASELINE_EVIDENCE = 10

/** Estados que el proceso automático vuelve a intentar. */
export function isRetryable(record: BaselineRecord | undefined): boolean {
  return !record || (!record.locked && (record.status === "pending" || record.status === "error"))
}

function emptyRecord(eventKey: string, participantId: string, previous: BaselineRecord | undefined): BaselineRecord {
  return {
    eventKey, participantId, status: "pending", capturedAt: null, tier: null, rank: null, lp: null, wins: null, losses: null,
    rankValue: null, reason: null, evidence: null, attempts: (previous?.attempts ?? 0) + 1, approvedAt: null, approvedBy: null, locked: false,
  }
}

function withSoloQ(record: BaselineRecord, soloQ: SoloQSnapshot | null): BaselineRecord {
  if (!soloQ) return record
  return { ...record, tier: soloQ.tier, rank: soloQ.rank, lp: soloQ.lp, wins: soloQ.wins, losses: soloQ.losses, rankValue: calcRankValue(soloQ.tier, soloQ.rank, soloQ.lp) }
}

export function decideBaseline(input: {
  eventKey: string
  participantId: string
  startMs: number
  captureMs: number
  previous: BaselineRecord | undefined
  result: BaselineObservationResult
}): BaselineRecord | null {
  const { previous, result } = input
  if (previous && (previous.locked || previous.status === "captured")) return null
  const base = emptyRecord(input.eventKey, input.participantId, previous)
  const at = new Date(input.captureMs).toISOString()
  const when = formatEventLongDateTime(new Date(input.captureMs))
  if (!result.ok) return { ...base, status: "error", reason: `Riot no respondió (${result.reason}); se reintentará.` }
  if (result.matchesSinceStart > 0) {
    return withSoloQ({ ...base, status: "needs_review", capturedAt: at, reason: `Jugó SoloQ después del inicio y antes de la captura (${when}): el LP leído no corresponde al inicio. Requiere revisión; no se reconstruye.` }, result.soloQ)
  }
  if (result.lastPreStartMatchEndMs !== null && result.lastPreStartMatchEndMs > input.startMs) {
    return withSoloQ({ ...base, status: "needs_review", capturedAt: at, reason: `Una partida SoloQ iniciada antes del inicio terminó después del inicio: el LP leído (${when}) puede incluir su resultado. Requiere revisión.` }, result.soloQ)
  }
  return withSoloQ(
    {
      ...base, status: "captured", capturedAt: at,
      reason: result.soloQ
        ? `Capturado el ${when} (hora de Chile), sin partidas SoloQ desde el inicio. No es una lectura en el instante exacto del inicio.`
        : `Sin clasificación en SoloQ al capturar (${when}), sin partidas desde el inicio.`,
    },
    result.soloQ,
  )
}

/** Resolución manual de un caso en revisión o con error (con evidencia). */
export function resolveBaseline(input: {
  eventKey: string
  participantId: string
  previous: BaselineRecord | undefined
  soloQ: SoloQSnapshot | null
  evidence: string
  nowMs: number
  actor: string
}): BaselineRecord | { error: string; status: number } {
  const { previous } = input
  if (previous?.locked) return { error: "La línea base ya fue aprobada: está bloqueada.", status: 409 }
  if (previous?.status === "captured") return { error: "Ese participante ya tiene línea base capturada.", status: 409 }
  const evidence = input.evidence.trim()
  if (evidence.length < MIN_BASELINE_EVIDENCE) return { error: `La resolución requiere evidencia (al menos ${MIN_BASELINE_EVIDENCE} caracteres).`, status: 400 }
  const base = emptyRecord(input.eventKey, input.participantId, previous)
  return withSoloQ(
    {
      ...base, status: "captured", capturedAt: new Date(input.nowMs).toISOString(), evidence: evidence.slice(0, 500),
      reason: `Resuelto manualmente por ${input.actor.slice(0, 80)}${previous?.reason ? ` (antes: ${previous.reason})` : ""}`.slice(0, 600),
    },
    input.soloQ,
  )
}

export interface BaselineSummary {
  eventKey: string
  approved: boolean
  approvedAt: string | null
  approvedBy: string | null
  counts: Record<BaselineStatus | "missing", number>
  participants: { alias: string; gameName: string; tagLine: string; status: BaselineStatus | "missing"; capturedAt: string | null; tier: string | null; rank: string | null; lp: number | null; reason: string | null; locked: boolean }[]
}

export function summarizeBaselines(
  eventKey: string,
  participants: readonly { id: string; alias: string; gameName: string; tagLine: string }[],
  records: readonly BaselineRecord[],
): BaselineSummary {
  const byId = new Map(records.map((r) => [r.participantId, r]))
  const counts: BaselineSummary["counts"] = { pending: 0, captured: 0, needs_review: 0, error: 0, missing: 0 }
  const rows = participants.map((p) => {
    const r = byId.get(p.id)
    const status: BaselineStatus | "missing" = r?.status ?? "missing"
    counts[status]++
    return { alias: p.alias, gameName: p.gameName, tagLine: p.tagLine, status, capturedAt: r?.capturedAt ?? null, tier: r?.tier ?? null, rank: r?.rank ?? null, lp: r?.lp ?? null, reason: r?.reason ?? null, locked: r?.locked ?? false }
  })
  const lockedRows = participants.map((p) => byId.get(p.id)).filter((r): r is BaselineRecord => Boolean(r?.locked))
  const approved = participants.length > 0 && lockedRows.length === participants.length
  const first = lockedRows[0]
  return { eventKey, approved, approvedAt: approved ? first?.approvedAt ?? null : null, approvedBy: approved ? first?.approvedBy ?? null : null, counts, participants: rows }
}

// ─────────────────────────────── Procedimientos administrativos ───────────────────────────────

export class BaselineError extends Error {
  constructor(public readonly status: number, message: string, public readonly details?: unknown) {
    super(message)
    this.name = "BaselineError"
  }
}

interface BaselineRepo {
  listActiveParticipants(): Promise<{ id: string; alias: string; gameName: string; tagLine: string }[]>
  listBaselines(eventKey: string): Promise<BaselineRecord[]>
  saveBaseline(record: BaselineRecord): Promise<boolean>
  approveBaselines(eventKey: string, approvedAt: string, approvedBy: string): Promise<number>
}

export async function getBaselineSummary(repo: BaselineRepo, eventKey: string): Promise<BaselineSummary> {
  const [participants, records] = await Promise.all([repo.listActiveParticipants(), repo.listBaselines(eventKey)])
  return summarizeBaselines(eventKey, participants, records)
}

/** Resolución manual con evidencia de un participante en revisión, con error o pendiente. */
export async function resolveParticipantBaseline(
  repo: BaselineRepo,
  eventKey: string,
  input: { gameName: string; tagLine: string; soloQ: SoloQSnapshot | null; evidence: string; actor: string },
  nowMs: number,
): Promise<BaselineSummary> {
  const actor = input.actor.trim()
  if (actor.length < 2) throw new BaselineError(400, "Indica quién registra la resolución (campo «actor»).")
  const participants = await repo.listActiveParticipants()
  const p = participants.find((x) => x.gameName.toLowerCase() === input.gameName.trim().toLowerCase() && x.tagLine.toLowerCase() === input.tagLine.trim().toLowerCase())
  if (!p) throw new BaselineError(404, "Participante no encontrado.")
  const previous = (await repo.listBaselines(eventKey)).find((r) => r.participantId === p.id)
  const next = resolveBaseline({ eventKey, participantId: p.id, previous, soloQ: input.soloQ, evidence: input.evidence, nowMs, actor })
  if ("error" in next) throw new BaselineError(next.status, next.error)
  if (!(await repo.saveBaseline(next))) throw new BaselineError(409, "La línea base de ese participante ya no admite cambios.")
  return getBaselineSummary(repo, eventKey)
}

/**
 * Aprobación manual: exige que todos los participantes activos tengan línea base "captured".
 * Bloquea las filas (no se sobrescriben). Repetirla no cambia nada (idempotente).
 */
export async function approveBaseline(repo: BaselineRepo, eventKey: string, actorRaw: string, nowMs: number): Promise<{ alreadyApproved: boolean; summary: BaselineSummary }> {
  const before = await getBaselineSummary(repo, eventKey)
  if (before.approved) return { alreadyApproved: true, summary: before }
  const actor = actorRaw.trim().slice(0, 80)
  if (actor.length < 2) throw new BaselineError(400, "Indica quién aprueba la línea base (campo «actor»).")
  const notReady = before.participants.filter((p) => p.status !== "captured")
  if (before.participants.length === 0 || notReady.length > 0) {
    throw new BaselineError(409, "Hay participantes sin línea base capturada: reintenta la captura o resuelve los casos en revisión.", notReady.map((p) => ({ alias: p.alias, status: p.status })))
  }
  await repo.approveBaselines(eventKey, new Date(nowMs).toISOString(), actor)
  return { alreadyApproved: false, summary: await getBaselineSummary(repo, eventKey) }
}
