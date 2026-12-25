import { NextRequest, NextResponse } from "next/server"
import { findParticipantByRiotId } from "@/lib/participantLookup"
import { enforceRateLimit } from "@/lib/rateLimit"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"
import { resolvePlatform } from "@/constants/regions"
import { getStoredSoloQ } from "@/lib/liveStatus"
import { findParticipantId, loadMatches } from "@/lib/matchHistory"
import { isRemake } from "@/lib/matchRules"

/** Partidas de la sección "Últimas partidas" del Resumen. */
const RECENT_MATCHES = 5

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, { bucketId: "api:player", limit: 30, windowMs: 60_000 })
  if (limited) return limited

  const { searchParams } = new URL(req.url)
  const gameName = searchParams.get("gameName") ?? ""
  const tagLine  = searchParams.get("tagLine")  ?? ""

  if (!gameName || !tagLine) {
    return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 })
  }

  // Todo sale de Neon: rango/LP guardados por los trabajos programados y las mismas partidas que muestran
  // el Historial y el Ranking. Navegar por la web nunca consulta Riot.
  const cfg = getEventConfig()
  const cacheKey = eventCacheKey(`api:player:${gameName.toLowerCase()}#${tagLine.toLowerCase()}`, cfg)
  const result = await withServerCache(cacheKey, 120, async () => {
    const dbRow = await findParticipantByRiotId(gameName, tagLine)
    if (!dbRow) return { _status: 404 as const }
    const platform = resolvePlatform(dbRow.region)

    const [participantId, stored] = await Promise.all([
      findParticipantId(gameName, tagLine),
      getStoredSoloQ(gameName, tagLine, dbRow.puuid),
    ])
    const matches = participantId ? await loadMatches(participantId, cfg, 0, RECENT_MATCHES) : []
    const soloQ = stored.soloQ

    const champMap: Record<string, { wins: number; games: number }> = {}
    for (const m of matches) {
      if (isRemake(m.duration)) continue
      if (!champMap[m.championName]) champMap[m.championName] = { wins: 0, games: 0 }
      champMap[m.championName].games++
      if (m.win) champMap[m.championName].wins++
    }
    const topChamps = Object.entries(champMap)
      .sort((a, b) => b[1].games - a[1].games)
      .slice(0, 5)
      .map(([name, stats]) => ({ name, ...stats }))

    return {
      _status: 200 as const,
      data: {
        gameName,
        tagLine,
        soloQ: soloQ
          ? { tier: soloQ.tier, rank: soloQ.rank, leaguePoints: soloQ.lp, wins: soloQ.wins, losses: soloQ.losses }
          : null,
        region:         platform,
        alias:          dbRow.alias          ?? null,
        twitchUsername: dbRow.twitch_username ?? null,
        streamUrl:      dbRow.stream_url      ?? null,
        matches,
        topChamps,
      },
    }
  })

  if (result._status === 404) return NextResponse.json({ error: "Jugador no registrado" }, { status: 404 })

  return NextResponse.json(result.data, {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
  })
}
