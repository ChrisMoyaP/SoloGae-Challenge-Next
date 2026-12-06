import type { HistoryMatch } from "@/lib/history/performanceSeries"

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
  /** Estimación de la última sincronización de partidas (ms) o null si no hay datos. */
  lastSyncMs: number | null
  matches: HistoryMatch[]
  /** Snapshots diarios reales de rango/LP (no se interpolan). */
  snapshots: PlayerHistorySnapshot[]
}
