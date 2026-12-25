import { calcKda, compareKdaTotals, countPerfectKdaMatches, sumKdaTotals, type KdaTotals } from "@/utils/kda"
import type { TournamentMatch } from "./matchRules"

/**
 * RF-69 — Rachas de victorias consecutivas.
 *
 * Recibe partidas VÁLIDAS (sin remakes, deduplicadas, en orden cronológico real: usar
 * `validTournamentMatches`). Una victoria suma; una derrota corta, salvo
 * las de `isExcusedLoss`. Los remakes ya fueron excluidos (ni suman ni cortan), salvo los
 * provocados por el participante, que cortan: para incluirlos, usar `streakTimeline`.
 *
 * Cada racha es un BLOQUE distinto de victorias consecutivas: una subsecuencia de la mejor
 * racha nunca cuenta como segunda racha.
 */
export interface StreakBlock {
  length: number
  startTs: number
  endTs: number
  matchIds: string[]
  totals: KdaTotals
  /** KDA acumulado de las partidas de la racha (precisión completa). */
  kda: number
  perfectGames: number
  /** true si la racha sigue abierta (la última partida válida fue victoria). */
  active: boolean
}

export interface StreakSummary {
  current: number
  /** Mejor racha. Con varias de igual longitud máxima: la de mayor KDA acumulado. */
  best: StreakBlock | null
  /** Segunda mejor racha (otro bloque); puede tener la misma longitud que la mejor. */
  second: StreakBlock | null
  /** Todas las rachas, en orden cronológico. */
  history: StreakBlock[]
}

function makeBlock(matches: TournamentMatch[], active: boolean): StreakBlock {
  const totals = sumKdaTotals(matches)
  return {
    length: matches.length,
    startTs: matches[0].ts,
    endTs: matches[matches.length - 1].ts,
    matchIds: matches.map((m) => m.matchId),
    totals,
    kda: calcKda(totals),
    perfectGames: countPerfectKdaMatches(matches),
    active,
  }
}

/** Orden de calidad de un bloque: longitud desc → KDA acumulado desc → más antiguo primero (estable). */
export function compareStreakBlocks(a: StreakBlock, b: StreakBlock): number {
  return b.length - a.length || compareKdaTotals(a.totals, b.totals) || a.startTs - b.startTs
}

export function summarizeStreaks(validMatches: readonly TournamentMatch[]): StreakSummary {
  const history: StreakBlock[] = []
  let run: TournamentMatch[] = []
  for (const m of validMatches) {
    if (m.win && !m.ownRemake) run.push(m)
    else if (m.excusedLoss) continue // terminada por el AFK de un compañero: ni suma ni corta
    else if (run.length > 0) {
      history.push(makeBlock(run, false))
      run = []
    }
  }
  if (run.length > 0) history.push(makeBlock(run, true))
  const ranked = [...history].sort(compareStreakBlocks)
  return { current: run.length, best: ranked[0] ?? null, second: ranked[1] ?? null, history }
}

/** Compatibilidad: mejor racha y racha actual (solo longitudes). */
export function computeStreaks(results: { ts: number; matchId: string; win: boolean }[]): { best: number; current: number } {
  const ordered = [...results].sort((a, b) => a.ts - b.ts || a.matchId.localeCompare(b.matchId))
  let best = 0
  let run = 0
  for (const r of ordered) {
    run = r.win ? run + 1 : 0
    if (run > best) best = run
  }
  return { best, current: run }
}
