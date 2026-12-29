import { getZonedParts } from "@/constants/events"
import { normalizeMatches, type HistoryMatch } from "@/lib/history/performanceSeries"
import { calcWinrate } from "@/utils/CalcWinrate"

/** Con menos partidas, el porcentaje dice poco y se muestra atenuado. */
export const MIN_RELIABLE_GAMES = 5
/** Pausa entre el fin de una partida y el inicio de la siguiente que separa dos sesiones. */
const SESSION_BREAK_MS = 60 * 60_000

export interface PatternRow {
  label: string
  games: number
  /** null sin partidas. */
  winrate: number | null
}

export interface PatternGroup {
  title: string
  rows: PatternRow[]
}

export interface PlayPatterns {
  secondsPlayed: number
  gamesPerSession: number
  groups: PatternGroup[]
}

function row(label: string, matches: readonly HistoryMatch[]): PatternRow {
  const wins = matches.filter((m) => m.win).length
  return { label, games: matches.length, winrate: matches.length > 0 ? calcWinrate(wins, matches.length - wins) : null }
}

/** Hábitos del participante en el torneo; null sin partidas válidas. */
export function buildPlayPatterns(history: readonly HistoryMatch[]): PlayPatterns | null {
  const matches = normalizeMatches(history)
  if (matches.length === 0) return null

  const sessions: HistoryMatch[][] = []
  for (const m of matches) {
    const session = sessions.at(-1)
    const prev = session?.at(-1)
    if (session && prev && m.ts - (prev.ts + (prev.duration ?? 0) * 1000) < SESSION_BREAK_MS) session.push(m)
    else sessions.push([m])
  }

  const after = (win: boolean) => sessions.flatMap((s) => s.filter((_, i) => i > 0 && s[i - 1].win === win))
  const nth = (from: number, to: number) => sessions.flatMap((s) => s.slice(from - 1, to))
  const hours = (from: number, to: number) => matches.filter((m) => {
    const { hour } = getZonedParts(new Date(m.ts))
    return hour >= from && hour < to
  })
  const minutes = (from: number, to: number) => matches.filter((m) => m.duration != null && m.duration >= from * 60 && m.duration < to * 60)
  const side = (teamId: number) => matches.filter((m) => m.teamId === teamId)

  return {
    secondsPlayed: matches.reduce((sum, m) => sum + (m.duration ?? 0), 0),
    gamesPerSession: matches.length / sessions.length,
    groups: [
      { title: "Después de ganar o perder", rows: [row("Tras una victoria", after(true)), row("Tras una derrota", after(false))] },
      { title: "Según la partida de la sesión", rows: [row("1.ª y 2.ª", nth(1, 2)), row("3.ª y 4.ª", nth(3, 4)), row("5.ª o más", nth(5, Infinity))] },
      { title: "Por horario", rows: [row("Madrugada (0 a 6 h)", hours(0, 6)), row("Mañana (6 a 12 h)", hours(6, 12)), row("Tarde (12 a 18 h)", hours(12, 18)), row("Noche (18 a 24 h)", hours(18, 24))] },
      { title: "Por duración", rows: [row("Menos de 25 min", minutes(0, 25)), row("De 25 a 35 min", minutes(25, 35)), row("35 min o más", minutes(35, Infinity))] },
      { title: "Lado del mapa", rows: [row("Azul", side(100)), row("Rojo", side(200))] },
    ],
  }
}
