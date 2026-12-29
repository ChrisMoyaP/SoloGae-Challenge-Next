import type { MatchEndContext } from "@/types/Ingest"
import { isDuringSuspension, type SuspensionPeriod } from "./suspensions"

/**
 * Partidas VÁLIDAS para premios y estadísticas del torneo (RF-66…RF-72).
 *
 * - La ingesta solo guarda Ranked Solo/Duo (queue 420) dentro del periodo del torneo.
 * - Remake: la base no guarda el indicador de Riot (`gameEndedInEarlySurrender`), así que se
 *   identifica por duración: < 300 s (5 min). Un remake de Riot ocurre antes de los ~3:30 min
 *   y ninguna partida normal termina antes de los 15 min (rendición), por lo que el umbral
 *   no confunde partidas reales. Decisión documentada en el informe (RF-63/RF-66).
 *   Los remakes no cuentan como partidas ni suman a la racha; solo la interrumpe el que provocó el
 *   propio participante (`isOwnRemake`).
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

/**
 * Derrota que NO corta la racha: Riot la registra como derrota, pero la partida se terminó antes por culpa de
 * otro jugador del equipo (rendición con un compañero AFK, o término por conducta grave de un compañero). Riot
 * no descuenta LP en esos casos. Si la causó el propio participante, corta la racha como cualquier derrota.
 * Sin datos (`null`) se trata como derrota normal. Solo afecta a la racha: sigue siendo una derrota en los totales.
 */
export function isExcusedLoss(win: boolean, durationSeconds: number | null | undefined, end: MatchEndContext | null | undefined): boolean {
  if (win || !end || isRemake(durationSeconds) || end.ownAfk !== false || end.ownGriefEnd === true) return false
  return (end.surrender === true && end.teammateAfk === true) || end.teamGriefEnd === true
}

/** Remake provocado por el propio participante (Riot lo marca AFK): no cuenta como partida, pero corta la racha. */
export function isOwnRemake(durationSeconds: number | null | undefined, end: MatchEndContext | null | undefined): boolean {
  return isRemake(durationSeconds) && end?.ownAfk === true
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
  /** Derrota que no corta la racha (ver `isExcusedLoss`). Ausente = no. */
  excusedLoss?: boolean
  /** Remake provocado por el participante (ver `isOwnRemake`): solo lo usa `streakTimeline`. */
  ownRemake?: boolean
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
  return streakTimeline(matches, window, suspensions).filter((m) => !m.ownRemake)
}

/** Partidas válidas más los remakes provocados por el participante. Solo para calcular rachas, nunca totales. */
export function streakTimeline(
  matches: readonly TournamentMatch[],
  window?: { fromMs: number; toMs: number },
  suspensions?: readonly SuspensionPeriod[],
): TournamentMatch[] {
  const byId = new Map<string, TournamentMatch>()
  for (const m of matches) {
    if (!m || typeof m.matchId !== "string" || !Number.isFinite(m.ts) || typeof m.win !== "boolean") continue
    if (isRemake(m.duration) && !m.ownRemake) continue
    if (window && (m.ts < window.fromMs || m.ts >= window.toMs)) continue
    if (isDuringSuspension(m.ts, suspensions)) continue
    if (!byId.has(m.matchId)) byId.set(m.matchId, m)
  }
  return [...byId.values()].sort((a, b) => a.ts - b.ts || a.matchId.localeCompare(b.matchId))
}
