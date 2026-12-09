import { isDuringSuspension, type SuspensionPeriod } from "./suspensions"

/**
 * Partidas VÁLIDAS para premios y estadísticas del torneo (RF-66…RF-72).
 *
 * - La ingesta solo guarda Ranked Solo/Duo (queue 420) dentro del periodo del torneo.
 * - Remake: la base no guarda el indicador de Riot (`gameEndedInEarlySurrender`), así que se
 *   identifica por duración: < 300 s (5 min). Un remake de Riot ocurre antes de los ~3:30 min
 *   y ninguna partida normal termina antes de los 15 min (rendición), por lo que el umbral
 *   no confunde partidas reales. Decisión documentada en el informe (RF-63/RF-66).
 *   Los remakes no cuentan como partidas, ni suman ni interrumpen rachas.
 * - Duplicados (mismo matchId) se cuentan una sola vez; el orden es cronológico real.
 */
export const REMAKE_MAX_DURATION_SECONDS = 300

/**
 * RF-76 — Mismo criterio en SQL para las rutas que agregan en la base (ranking, perfil,
 * estadísticas, predicción): `(game_duration IS NULL OR game_duration >= 300)`. Si cambia el
 * umbral, actualizar esas consultas (la prueba `statsConsistency.test.ts` lo verifica).
 */
export const REMAKE_SQL_CONDITION = `(game_duration IS NULL OR game_duration >= ${REMAKE_MAX_DURATION_SECONDS})`

export function isRemake(gameDurationSeconds: number | null | undefined): boolean {
  return typeof gameDurationSeconds === "number" && Number.isFinite(gameDurationSeconds) && gameDurationSeconds < REMAKE_MAX_DURATION_SECONDS
}

export interface TournamentMatch {
  matchId: string
  /** Inicio de la partida (ms UTC). */
  ts: number
  win: boolean
  kills: number
  deaths: number
  assists: number
  championName: string
  /** Duración en segundos; null si se desconoce (se considera válida). */
  duration: number | null
}

/**
 * Filtro CENTRAL de partidas competitivas: deduplica por matchId, descarta remakes, partidas
 * fuera de [fromMs, toMs), partidas iniciadas durante una suspensión (RF-123) y filas
 * incompletas, y ordena cronológicamente (desempate estable por matchId).
 */
export function validTournamentMatches(
  matches: readonly TournamentMatch[],
  window?: { fromMs: number; toMs: number },
  suspensions?: readonly SuspensionPeriod[],
): TournamentMatch[] {
  const byId = new Map<string, TournamentMatch>()
  for (const m of matches) {
    if (!m || typeof m.matchId !== "string" || !Number.isFinite(m.ts) || typeof m.win !== "boolean") continue
    if (isRemake(m.duration)) continue
    if (window && (m.ts < window.fromMs || m.ts >= window.toMs)) continue
    if (isDuringSuspension(m.ts, suspensions)) continue
    if (!byId.has(m.matchId)) byId.set(m.matchId, m)
  }
  return [...byId.values()].sort((a, b) => a.ts - b.ts || a.matchId.localeCompare(b.matchId))
}
