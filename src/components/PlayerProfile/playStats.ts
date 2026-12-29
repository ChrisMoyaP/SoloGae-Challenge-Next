import type { HistoryMatch } from "@/lib/history/performanceSeries"
import { isRemake } from "@/lib/matchRules"
import { calcKda, sumKdaTotals } from "@/utils/kda"
import { calcWinrate } from "@/utils/CalcWinrate"

export interface PlayGroup {
  /** Campeón o posición, según el agrupador. */
  name: string
  games: number
  winrate: number
  avgKills: number
  avgDeaths: number
  avgAssists: number
  /** KDA acumulado (métrica oficial). */
  kda: number
}

/** Totales por campeón o posición en todo el torneo, sin remakes ni filas sin ese dato; más jugados primero. */
export function groupMatches(matches: readonly HistoryMatch[], by: "championName" | "teamPosition"): PlayGroup[] {
  const groups = new Map<string, HistoryMatch[]>()
  for (const m of matches) {
    const name = m[by]
    if (!name || isRemake(m.duration)) continue
    groups.set(name, [...(groups.get(name) ?? []), m])
  }
  return [...groups]
    .map(([name, ms]) => {
      const games = ms.length
      const wins = ms.filter((m) => m.win).length
      const totals = sumKdaTotals(ms)
      return {
        name, games, winrate: calcWinrate(wins, games - wins), kda: calcKda(totals),
        avgKills: totals.kills / games, avgDeaths: totals.deaths / games, avgAssists: totals.assists / games,
      }
    })
    .sort((a, b) => b.games - a.games || b.winrate - a.winrate || a.name.localeCompare(b.name))
}
