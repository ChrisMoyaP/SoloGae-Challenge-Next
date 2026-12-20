import { NextResponse } from "next/server"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig, toEventDateString } from "@/constants/events"
import { buildLeaderboardRows } from "@/lib/leaderboardServer"
import { getCapturedStandings, getFrozenResults } from "@/lib/closure/service"

/**
 * Ranking general. Lógica en src/lib/leaderboardServer.ts.
 * RF-C6-14: con el cierre aprobado se sirve el ranking congelado (rango definitivo capturado),
 * sin consultar Riot; ninguna partida posterior lo modifica. Con la captura completa (aún sin
 * aprobar) el ranking ya usa el rango definitivo capturado.
 */
export async function GET() {
  const cfg = getEventConfig()
  const frozen = await getFrozenResults(cfg)
  if (frozen) {
    return NextResponse.json(frozen.leaderboard, {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    })
  }
  const captured = await getCapturedStandings(cfg)
  if (captured) {
    const rows = await withServerCache(eventCacheKey("api:leaderboard:captured", cfg), 60, () => buildLeaderboardRows(cfg, { frozen: captured }))
    return NextResponse.json(rows, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } })
  }
  const today = toEventDateString(new Date())
  const rows = await withServerCache(eventCacheKey(`api:leaderboard:all:${today}`, cfg), 60, () => buildLeaderboardRows(cfg))

  return NextResponse.json(rows, {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
  })
}
