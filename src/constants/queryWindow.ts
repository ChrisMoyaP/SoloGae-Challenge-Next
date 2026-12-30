import type { EventConfig } from "./events"

/**
 * Ventana de consultas automáticas (Riot, Neon y Worker), derivada de las fechas del torneo:
 * [inicio − 1 h, fin + 30 min). Edición oficial: 15-ene 20:00 → 14-feb 21:30 (hora de Chile).
 * El Worker repite estos límites en ACTIVE_FROM / ACTIVE_UNTIL (workers/sologae-scheduler/wrangler.toml).
 */
export const QUERY_LEAD_MS = 60 * 60_000
export const QUERY_TAIL_MS = 30 * 60_000

type Period = Pick<EventConfig, "start" | "end">

export function hasQueryWindowOpened(nowMs: number, cfg: Period): boolean {
  return nowMs >= cfg.start.getTime() - QUERY_LEAD_MS
}

export function hasQueryWindowClosed(nowMs: number, cfg: Period): boolean {
  return nowMs >= cfg.end.getTime() + QUERY_TAIL_MS
}
