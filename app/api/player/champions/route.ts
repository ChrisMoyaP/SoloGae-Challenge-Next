import { NextRequest, NextResponse } from "next/server"
import { enforceRateLimit } from "@/lib/rateLimit"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"
import { findParticipantId } from "@/lib/matchHistory"
import { buildChampionStats, loadChampionAverages, loadChampionTotals } from "@/lib/championStats"
import type { ChampionStats } from "@/types/ChampionStats"

/** Pestaña Campeones del perfil: CS, oro, pentakills y puesto en el torneo por campeón. Solo Neon, nunca Riot. */
export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, { bucketId: "api:player:champions", limit: 30, windowMs: 60_000 })
  if (limited) return limited

  const { searchParams } = new URL(req.url)
  const gameName = searchParams.get("gameName") ?? ""
  const tagLine = searchParams.get("tagLine") ?? ""
  if (!gameName || !tagLine) return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 })

  const cfg = getEventConfig()
  try {
    const result = await withServerCache(
      eventCacheKey(`api:player-champions:${gameName.toLowerCase()}#${tagLine.toLowerCase()}`, cfg),
      120,
      async (): Promise<ChampionStats[] | null> => {
        const participantId = await findParticipantId(gameName, tagLine)
        if (!participantId) return null
        const [averages, totals] = await Promise.all([
          loadChampionAverages(participantId, cfg),
          // Igual para todos los perfiles: se comparte en caché.
          withServerCache(eventCacheKey("champion-totals", cfg), 120, () => loadChampionTotals(cfg)),
        ])
        return buildChampionStats(participantId, averages, totals)
      },
    )
    if (!result) return NextResponse.json({ error: "Jugador no registrado" }, { status: 404 })
    return NextResponse.json(result, { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=240" } })
  } catch (err) {
    console.error("[player-champions] Error obteniendo campeones", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "No se pudieron obtener los campeones" }, { status: 500 })
  }
}
