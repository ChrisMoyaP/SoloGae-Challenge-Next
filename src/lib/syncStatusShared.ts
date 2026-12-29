/**
 * RF-75 — Tipos y reglas de la sincronización individual, sin acceso a la base (usable en el
 * cliente). La persistencia está en `src/lib/syncStatus.ts` (solo servidor).
 */

/** La ingesta corre una vez al día (vercel.json, 09:00 UTC): más de 26 h sin éxito = desactualizado. */
export const SYNC_STALE_AFTER_MS = 26 * 60 * 60 * 1000

export type SyncErrorCode = "puuid_unresolved" | "list_failed" | "detail_pending" | "save_failed" | "unexpected"

export const SYNC_ERROR_LABEL: Record<SyncErrorCode, string> = {
  puuid_unresolved: "No se pudo identificar la cuenta en Riot",
  list_failed: "Riot no entregó la lista de partidas",
  detail_pending: "Quedaron partidas pendientes para la próxima sincronización",
  save_failed: "No se pudieron guardar algunas partidas",
  unexpected: "Error inesperado durante la sincronización",
}

const CODES = Object.keys(SYNC_ERROR_LABEL) as SyncErrorCode[]

export function parseSyncError(v: unknown): SyncErrorCode | null {
  return typeof v === "string" && (CODES as string[]).includes(v) ? (v as SyncErrorCode) : null
}

export interface SyncAttemptResult {
  participantId: string
  attemptMs: number
  ok: boolean
  error: SyncErrorCode | null
}

export interface ParticipantSyncInfo {
  /** Último intento de sincronización (ms) o null si no hay registro. */
  lastAttemptMs: number | null
  /** Última sincronización exitosa (ms). Con `source: "global"` es una estimación común a todos. */
  lastSuccessMs: number | null
  /** Error del último intento (null si fue exitoso o no hay registro). */
  lastError: SyncErrorCode | null
  /** Inicio de la última partida registrada del participante (ms). */
  lastMatchMs: number | null
  /** Último snapshot de rango (YYYY-MM-DD, hora de Chile). */
  lastSnapshotDate: string | null
  /** "registro": tabla por participante · "global": estimación anterior · "none": sin datos. */
  source: "registro" | "global" | "none"
  /** Más de SYNC_STALE_AFTER_MS sin una sincronización exitosa (o con error vigente). */
  stale: boolean
}

export function evaluateSync(
  input: Omit<ParticipantSyncInfo, "stale" | "source"> & { source?: ParticipantSyncInfo["source"] },
  nowMs: number,
): ParticipantSyncInfo {
  const source = input.source ?? (input.lastAttemptMs !== null || input.lastSuccessMs !== null ? "registro" : "none")
  const tooOld = input.lastSuccessMs === null || nowMs - input.lastSuccessMs > SYNC_STALE_AFTER_MS
  return { ...input, source, stale: source !== "none" && (tooOld || input.lastError !== null) }
}
