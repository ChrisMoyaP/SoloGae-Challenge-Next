import type { MatchSummary, PlayerMatchesPage } from "@/types/MatchSummary"

/**
 * OBS-07 — Une las páginas cargadas sin duplicados (por matchId) y en orden descendente.
 * Si la ingesta agrega partidas entre una página y otra, el desplazamiento por offset puede
 * repetir la última partida de la página anterior: aquí se descarta.
 */
export function mergeMatchPages(pages: readonly PlayerMatchesPage[] | undefined): { matches: MatchSummary[]; total: number } {
  if (!pages || pages.length === 0) return { matches: [], total: 0 }
  const seen = new Set<string>()
  const matches: MatchSummary[] = []
  for (const page of pages) {
    for (const m of page.matches) {
      if (seen.has(m.matchId)) continue
      seen.add(m.matchId)
      matches.push(m)
    }
  }
  matches.sort((a, b) => b.gameStartTimestamp - a.gameStartTimestamp || (a.matchId < b.matchId ? 1 : a.matchId > b.matchId ? -1 : 0))
  // El total más reciente es el de la última página pedida; nunca menor que lo ya cargado.
  const total = Math.max(pages[pages.length - 1].total, matches.length)
  return { matches, total }
}
