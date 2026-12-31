import { unstable_cache } from "next/cache"
import { getEventPhase, type EventConfig } from "@/constants/events"
import { ENTRY_FEE_CLP } from "@/constants/edition"
import { drawEventKey } from "@/lib/challenges"
import { invalidateServerCache, withServerCache } from "@/lib/serverCache"
import type { ClosurePool } from "@/types/Closure"
import type { PoolRecord, PublicPool } from "@/types/Ops"
import type { OpsRepository, PoolCandidate } from "./repository"
import { getOpsRepository, isMissingTable } from "./service"

/**
 * RF-C7-05 — Pozo del torneo (decisión D2): participantes confirmados × inscripción ($15.000).
 *
 * "Confirmado" = inscripción de la edición que NO está retirada:
 *  - competition_status <> 'withdrawn' (RF-71: estado competitivo; 'suspended' y 'disqualified'
 *    siguen contando: pagaron y su retiro/sanción posterior no devuelve la inscripción);
 *  - y sin el marcador histórico twitch_username = 'RETIRADO' (anterior a RF-71, significaba
 *    retiro; se excluye por consistencia con countActiveParticipants).
 * `active` NO se usa: es visibilidad en el sitio, no confirmación de pago.
 * Regla operativa: una inscripción cancelada antes del inicio se marca 'withdrawn' o se elimina.
 *
 * Al inicio, la organización CONGELA el pozo (procedimiento protegido e idempotente). Desde ahí no
 * cambia por retiros, suspensiones, descalificaciones ni cambios de participantes.
 */
export const RETIRED_MARKER = "RETIRADO"

export function isConfirmedParticipant(c: PoolCandidate): boolean {
  return c.competitionStatus !== "withdrawn" && (c.twitchUsername ?? "").trim().toUpperCase() !== RETIRED_MARKER
}

export function countConfirmed(candidates: readonly PoolCandidate[]): number {
  return candidates.filter(isConfirmedParticipant).length
}

export function poolTotal(participants: number, entryFee = ENTRY_FEE_CLP): number {
  return Math.max(0, participants) * entryFee
}

export function toPublicPool(frozen: PoolRecord | null, confirmed: number, entryFee = ENTRY_FEE_CLP): PublicPool {
  if (frozen) return { status: "frozen", participants: frozen.participants, entryFee: frozen.entryFee, total: frozen.total, frozenAt: frozen.frozenAt }
  return { status: "calculated", participants: confirmed, entryFee, total: poolTotal(confirmed, entryFee), frozenAt: null }
}

const CACHE_PREFIX = "pool:"

async function readFrozen(repo: OpsRepository, eventKey: string): Promise<PoolRecord | null> {
  try {
    return await repo.getPool(eventKey)
  } catch (err) {
    // 42P01: migración sin aplicar → aún no hay pozo congelado (comportamiento anterior).
    if (!isMissingTable(err)) console.error("[pool] No se pudo leer el pozo congelado", err instanceof Error ? err.name : "desconocido")
    return null
  }
}

/** Pozo público (congelado o calculado). null si no se puede determinar. Caché corta. */
export async function getPublicPool(cfg: EventConfig, repo: OpsRepository = getOpsRepository()): Promise<PublicPool | null> {
  const eventKey = drawEventKey(cfg)
  try {
    return await withServerCache(`${CACHE_PREFIX}${eventKey}`, 60, async () => {
      const frozen = await readFrozen(repo, eventKey)
      if (frozen) return toPublicPool(frozen, frozen.participants)
      return toPublicPool(null, countConfirmed(await repo.listPoolCandidates()))
    })
  } catch (err) {
    console.error("[pool] No se pudo calcular el pozo", err instanceof Error ? err.name : "desconocido")
    return null
  }
}

/**
 * Pozo para el cálculo DEFINITIVO del cierre (computeFinalResults): el congelado; si no existe,
 * comportamiento conservador documentado: participantes confirmados al momento de aprobar
 * (basis "calculated", queda visible en los resultados). null si tampoco se puede contar.
 */
export async function resolveClosurePool(cfg: EventConfig, repo: OpsRepository = getOpsRepository()): Promise<ClosurePool | null> {
  const frozen = await readFrozen(repo, drawEventKey(cfg))
  if (frozen) return { participants: frozen.participants, basis: "frozen" }
  try {
    return { participants: countConfirmed(await repo.listPoolCandidates()), basis: "calculated" }
  } catch (err) {
    console.error("[pool] No se pudo contar a los participantes confirmados", err instanceof Error ? err.name : "desconocido")
    return null
  }
}

export const PRE_START_POOL_TAG = "pre-start-pool"

/**
 * Inscritos confirmados para Premios mientras las API públicas están cerradas. Se guarda hasta la
 * siguiente importación (revalidateTag) o despliegue: las visitas no consultan la base. 0 desde el
 * inicio (ya responde /api/challenges) o si no se puede contar (el fallo no se guarda).
 */
export async function getPreStartParticipants(cfg: EventConfig): Promise<number> {
  if (getEventPhase(Date.now(), cfg) !== "before") return 0
  const count = unstable_cache(async () => {
    const pool = await resolveClosurePool(cfg)
    if (!pool) throw new PoolError(503, "No se pudo contar a los inscritos.")
    return pool.participants
  }, [PRE_START_POOL_TAG, drawEventKey(cfg), process.env.VERCEL_DEPLOYMENT_ID ?? ""], { tags: [PRE_START_POOL_TAG], revalidate: false })
  return count().catch(() => 0)
}

export class PoolError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
    this.name = "PoolError"
  }
}

export interface FreezeResult {
  alreadyFrozen: boolean
  pool: PoolRecord
}

/**
 * Congela el pozo (idempotente: repetirlo devuelve el congelado sin cambios). Solo desde el inicio
 * del torneo (la lista de confirmados debe estar cerrada).
 */
export async function freezePool(opts: { repo: OpsRepository; cfg: EventConfig; actor: string; notes?: string | null; nowMs: number }): Promise<FreezeResult> {
  const eventKey = drawEventKey(opts.cfg)
  const existing = await opts.repo.getPool(eventKey)
  if (existing) return { alreadyFrozen: true, pool: existing }
  if (getEventPhase(opts.nowMs, opts.cfg) === "before") {
    throw new PoolError(409, "El torneo aún no comienza: el pozo se congela desde el inicio (15-ene 21:00, hora de Chile).")
  }
  const actor = opts.actor.trim().slice(0, 80)
  if (actor.length < 2) throw new PoolError(400, "Indica quién congela el pozo (campo «actor»).")
  const participants = countConfirmed(await opts.repo.listPoolCandidates())
  const stored = await opts.repo.freezePool({
    eventKey, participants, entryFee: ENTRY_FEE_CLP, total: poolTotal(participants), frozenAt: new Date(opts.nowMs).toISOString(),
    frozenBy: actor, method: "participantes confirmados (competition_status <> 'withdrawn', sin marcador RETIRADO) × inscripción",
    notes: opts.notes?.trim().slice(0, 300) || null,
  })
  invalidateServerCache(CACHE_PREFIX)
  invalidateServerCache("api:")
  return { alreadyFrozen: stored.frozenAt !== new Date(opts.nowMs).toISOString() || stored.frozenBy !== actor, pool: stored }
}
