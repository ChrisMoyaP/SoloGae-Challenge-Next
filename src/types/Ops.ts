/**
 * Ciclo 7 — Automatización y estabilidad operativa (tipos compartidos, sin acceso a la base).
 *
 * - Trabajos programados (RF-C7-01/02/03/08): ingesta y snapshot, con lease atómico y registro.
 * - Capturas de rango por franja de 30 min (RF-C7-03), línea base (RF-C7-04) y pozo (RF-C7-05).
 */

export type JobName = "ingest" | "snapshot"
export const JOB_NAMES: readonly JobName[] = ["ingest", "snapshot"]

/** Origen de la ejecución (solo informativo; nunca incluye credenciales). */
export type JobSource = "scheduler" | "vercel-cron" | "manual" | "legacy-route" | "simulation"

export type JobRunStatus = "running" | "success" | "failed" | "incomplete"

/**
 * Códigos de error de una ejecución (nunca mensajes de Riot ni datos sensibles):
 *  - riot_key_invalid: Riot respondió 401/403 (clave inválida o expirada). Aborta la ejecución.
 *  - deadline: se agotó el presupuesto de tiempo (continúa en la siguiente ejecución).
 *  - partial: terminó con participantes o partidas pendientes / con fallos por participante.
 *  - db_error: error de base de datos.
 *  - config_error: configuración del evento inválida.
 *  - lease_expired: la ejecución no terminó y su lease expiró (interrumpida).
 *  - unexpected: error inesperado.
 */
export type JobErrorCode = "riot_key_invalid" | "deadline" | "partial" | "db_error" | "config_error" | "lease_expired" | "unexpected"

export interface JobRunRecord {
  runId: string
  job: JobName
  source: JobSource
  status: JobRunStatus
  startedAt: string
  finishedAt: string | null
  leaseUntil: string
  errorCode: JobErrorCode | null
  /** Resumen sin datos sensibles (conteos, duración, motivo). */
  summary: Record<string, unknown> | null
}

/** Resultado de un trabajo, que el ejecutor registra. */
export interface JobOutcome {
  status: Exclude<JobRunStatus, "running">
  errorCode: JobErrorCode | null
  summary: Record<string, unknown>
}

// ─────────────────────────────── Capturas por franja ───────────────────────────────

export interface RankCapture {
  participantId: string
  eventKey: string
  /** Inicio de la franja de 30 min (ISO UTC). */
  slot: string
  /** Momento real de la lectura en Riot (ISO UTC). */
  capturedAt: string
  tier: string
  rank: string
  lp: number
  rankValue: number
  wins: number
  losses: number
}

// ─────────────────────────────── Línea base ───────────────────────────────

export type BaselineStatus = "pending" | "captured" | "needs_review" | "error"
export const BASELINE_STATUSES: readonly BaselineStatus[] = ["pending", "captured", "needs_review", "error"]

export interface BaselineRecord {
  eventKey: string
  participantId: string
  status: BaselineStatus
  /** Momento REAL de la captura (nunca se presenta como 00:00). */
  capturedAt: string | null
  tier: string | null
  rank: string | null
  lp: number | null
  wins: number | null
  losses: number | null
  rankValue: number | null
  /** Motivo del estado (p. ej. por qué requiere revisión). */
  reason: string | null
  /** Evidencia (obligatoria en una resolución manual). */
  evidence: string | null
  attempts: number
  approvedAt: string | null
  approvedBy: string | null
  locked: boolean
}

// ─────────────────────────────── Pozo ───────────────────────────────

export interface PoolRecord {
  eventKey: string
  participants: number
  entryFee: number
  total: number
  frozenAt: string
  frozenBy: string
  method: string
  notes: string | null
}

/** "frozen": congelado al inicio · "calculated": participantes confirmados actuales (aún sin congelar). */
export type PublicPoolStatus = "frozen" | "calculated"

/** Pozo público (sin quién lo congeló ni notas internas). */
export interface PublicPool {
  status: PublicPoolStatus
  participants: number
  entryFee: number
  total: number
  frozenAt: string | null
}
