/**
 * RF-C6-14 / RF-C6-15 — Cierre del torneo (decisiones D1, D2 y D11 del ciclo 6).
 *
 * Estados del cierre:
 *  - "open": aún no se inicia la captura (sin fila en tournament_closures).
 *  - "capturing": la organización está registrando el rango definitivo de cada participante.
 *  - "captured" (derivado, no se almacena): todos los participantes tienen rango definitivo; el
 *    ranking usa esos valores y los resultados quedan a la espera de la aprobación.
 *  - "approved": cierre aprobado; ranking, estadísticas y ganadores quedan congelados.
 */
export type ClosureStatus = "capturing" | "approved"
export type PublicClosureStatus = "open" | "capturing" | "captured" | "approved"

/**
 * Estado del rango definitivo de un participante:
 *  - "observed": primera lectura válida; falta una segunda lectura idéntica para confirmarla.
 *  - "pending_game": tiene una partida iniciada antes del cierre en curso, o Riot aún puede estar
 *    actualizando el LP de su última partida. Se vuelve a intentar.
 *  - "captured": rango confirmado con dos lecturas idénticas (definitivo).
 *  - "needs_review": no se puede determinar el rango correcto (p. ej. jugó después del cierre).
 *    Requiere revisión administrativa; nunca se reconstruye LP sin evidencia.
 *  - "error": falla transitoria de Riot; se vuelve a intentar.
 *  - "manual": registrado por la organización con evidencia (resolución de una revisión).
 */
export type StandingStatus = "observed" | "pending_game" | "captured" | "needs_review" | "error" | "manual"

export const FINAL_STANDING_STATUSES: readonly StandingStatus[] = ["captured", "manual"]

export interface SoloQSnapshot {
  tier: string
  rank: string
  lp: number
  wins: number
  losses: number
}

export interface FinalStanding {
  participantId: string
  status: StandingStatus
  /** null = sin clasificación en SoloQ (dato válido si se confirma). */
  soloQ: SoloQSnapshot | null
  lastMatchId: string | null
  lastMatchEnd: number | null
  observedAt: string | null
  capturedAt: string | null
  reason: string | null
  evidence: string | null
}

export interface ClosureRecord {
  eventKey: string
  status: ClosureStatus
  eventEnd: string
  startedAt: string
  approvedAt: string | null
  approvedBy: string | null
}

/**
 * Pozo usado al aprobar el cierre (queda fijo en los resultados persistidos). Desde el ciclo 7:
 * "frozen" (pozo congelado al inicio) o "calculated" (sin congelar: participantes confirmados al
 * aprobar). "confirmed"/"estimated" solo pueden aparecer en resultados anteriores al ciclo 7.
 */
export interface ClosurePool {
  participants: number
  basis: "frozen" | "calculated" | "confirmed" | "estimated"
}

/** Información pública del cierre (sin datos privados ni evidencias). */
export interface PublicClosure {
  status: PublicClosureStatus
  approvedAt: string | null
  pool: ClosurePool | null
}
