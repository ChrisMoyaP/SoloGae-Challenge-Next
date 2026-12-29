import type { HistoryMatch } from "@/lib/history/performanceSeries"
import type { ParticipantSyncInfo } from "@/lib/syncStatusShared"

export interface PlayerHistorySnapshot {
  date: string
  tier: string
  rank: string
  lp: number
  rankValue: number
}

/** Respuesta de /api/player/history (RF-58). Solo datos almacenados; no consulta Riot. */
export interface PlayerHistoryResponse {
  timeZone: string
  event: { start: string; end: string }
  /**
   * Última sincronización exitosa de partidas de ESTE participante (RF-75) o, si el registro
   * individual aún no existe (migración sin aplicar), la estimación global anterior.
   */
  lastSyncMs: number | null
  /** RF-75: detalle de la sincronización individual. */
  sync?: ParticipantSyncInfo
  matches: HistoryMatch[]
  /** Snapshots diarios reales de rango/LP (no se interpolan). */
  snapshots: PlayerHistorySnapshot[]
}
