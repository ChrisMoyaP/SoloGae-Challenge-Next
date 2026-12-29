import type { FinalStanding, SoloQSnapshot, StandingStatus } from "@/types/Closure"

/**
 * RF-C6-14 — Decisión de captura del rango definitivo de UN participante (alternativa B de D1).
 * Función pura: recibe lo que se observó en Riot y la captura anterior; devuelve el nuevo estado.
 *
 * Reglas (en orden):
 *  1. Una captura definitiva ("captured" o "manual") nunca se modifica: el proceso es idempotente.
 *  2. Error transitorio de Riot → "error" (se reintenta). Una observación previa se conserva.
 *     Error permanente (p. ej. sin PUUID) → "needs_review".
 *  3. Partida clasificatoria en curso:
 *       - iniciada antes del cierre → "pending_game" (se espera a que termine);
 *       - iniciada después del cierre → "needs_review" (prohibido jugar tras el cierre).
 *  4. Partidas clasificatorias iniciadas después del cierre ya terminadas → "needs_review": el LP
 *     actual no corresponde al cierre y no se reconstruye sin evidencia.
 *  5. La última partida iniciada antes del cierre terminó hace menos de CAPTURE_SETTLE_MS →
 *     "pending_game" (Riot puede tardar en actualizar el LP).
 *  6. Primera lectura → "observed". Segunda lectura idéntica (rango, división, LP, victorias y
 *     derrotas) al menos CAPTURE_CONFIRM_GAP_MS después → "captured". Si cambió → nueva
 *     observación (otra partida pudo no estar visible aún en Riot).
 *
 * En "needs_review" se conservan los valores observados antes (evidencia para la revisión), nunca
 * los posteriores al cierre.
 */
export const CAPTURE_SETTLE_MS = 10 * 60_000
export const CAPTURE_CONFIRM_GAP_MS = 10 * 60_000
/** Cola de SoloQ (Ranked Solo/Duo). */
export const RANKED_SOLO_QUEUE = 420

export interface RiotObservation {
  /** Partida en curso (cualquier cola) o null. */
  activeGame: { queueId: number; startMs: number } | null
  /** Partidas de SoloQ iniciadas desde el cierre. */
  postCloseMatchIds: string[]
  /** Última partida de SoloQ iniciada antes del cierre (con su hora de término). */
  lastPreCloseMatch: { id: string; endMs: number } | null
  /** Entrada de SoloQ; null = sin clasificación. */
  soloQ: SoloQSnapshot | null
}

export type ObservationResult =
  | { ok: true; observation: RiotObservation }
  | { ok: false; reason: string; permanent: boolean }

export interface CaptureInput {
  participantId: string
  eventEndMs: number
  nowMs: number
  previous: FinalStanding | null
  result: ObservationResult
}

const iso = (ms: number) => new Date(ms).toISOString()

export function sameSoloQ(a: SoloQSnapshot | null, b: SoloQSnapshot | null): boolean {
  if (a === null || b === null) return a === b
  return a.tier === b.tier && a.rank === b.rank && a.lp === b.lp && a.wins === b.wins && a.losses === b.losses
}

function base(input: CaptureInput): FinalStanding {
  return input.previous ?? {
    participantId: input.participantId, status: "error", soloQ: null, lastMatchId: null, lastMatchEnd: null,
    observedAt: null, capturedAt: null, reason: null, evidence: null,
  }
}

/** Conserva la evidencia observada antes, si existe, y cambia el estado. */
function keep(prev: FinalStanding, status: StandingStatus, reason: string): FinalStanding {
  return { ...prev, status, reason }
}

export function decideCapture(input: CaptureInput): FinalStanding {
  const prev = base(input)
  if (input.previous && (input.previous.status === "captured" || input.previous.status === "manual")) return input.previous
  if (input.nowMs < input.eventEndMs) return keep(prev, "error", "El torneo aún no termina: no se puede capturar.")

  const { result } = input
  if (!result.ok) {
    if (result.permanent) return keep(prev, "needs_review", result.reason)
    return keep(prev, prev.status === "observed" ? "observed" : "error", `Reintentar: ${result.reason}`)
  }
  const o = result.observation

  if (o.activeGame && o.activeGame.queueId === RANKED_SOLO_QUEUE) {
    if (o.activeGame.startMs < input.eventEndMs) {
      return keep(prev, "pending_game", "Tiene una partida de SoloQ iniciada antes del cierre en curso.")
    }
    return keep(prev, "needs_review", "Inició una partida de SoloQ después del cierre: revisión administrativa.")
  }
  if (o.postCloseMatchIds.length > 0) {
    return keep(
      prev,
      "needs_review",
      `Jugó ${o.postCloseMatchIds.length} partida(s) de SoloQ después del cierre: el LP actual no corresponde al cierre.`,
    )
  }
  if (o.lastPreCloseMatch && input.nowMs - o.lastPreCloseMatch.endMs < CAPTURE_SETTLE_MS) {
    return keep(prev, "pending_game", "Su última partida terminó hace poco: se espera a que Riot actualice el LP.")
  }

  const reading = {
    soloQ: o.soloQ,
    lastMatchId: o.lastPreCloseMatch?.id ?? null,
    lastMatchEnd: o.lastPreCloseMatch?.endMs ?? null,
  }
  if (prev.status === "observed" && prev.observedAt && sameSoloQ(prev.soloQ, o.soloQ) && prev.lastMatchId === reading.lastMatchId) {
    if (input.nowMs - Date.parse(prev.observedAt) >= CAPTURE_CONFIRM_GAP_MS) {
      return { ...prev, ...reading, status: "captured", capturedAt: iso(input.nowMs), reason: null }
    }
    const from = iso(Date.parse(prev.observedAt) + CAPTURE_CONFIRM_GAP_MS)
    return { ...prev, status: "observed", reason: `Primera lectura registrada; la confirmación está disponible desde ${from}.` }
  }
  return {
    ...prev,
    ...reading,
    status: "observed",
    observedAt: iso(input.nowMs),
    capturedAt: null,
    reason: prev.status === "observed" ? "El rango cambió entre lecturas: se registró una nueva primera lectura." : "Primera lectura registrada; falta la confirmación.",
  }
}
