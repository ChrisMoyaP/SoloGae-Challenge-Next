import { NextRequest, NextResponse } from "next/server"
import { enforceRateLimit } from "@/lib/rateLimit"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"
import { findParticipantId } from "@/lib/matchHistory"
import { buildPlayerRecords, loadTournamentRecords } from "@/lib/playerRecords"

/** Récords personales del torneo (pestaña Logros del perfil). Solo Neon, nunca Riot. */
export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, { bucketId: "api:player:records", limit: 30, windowMs: 60_000 })
  if (limited) return limited

  const { searchParams } = new URL(req.url)
  const gameName = searchParams.get("gameName") ?? ""
  const tagLine = searchParams.get("tagLine") ?? ""
  if (!gameName || !tagLine) return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 })

  const cfg = getEventConfig()
  try {
    const [participantId, rows] = await Promise.all([
      findParticipantId(gameName, tagLine),
      // Igual para todos los perfiles: se comparte en caché.
      withServerCache(eventCacheKey("tournament-records", cfg), 180, () => loadTournamentRecords(cfg)),
    ])
    if (!participantId) return NextResponse.json({ error: "Jugador no registrado" }, { status: 404 })
    return NextResponse.json(buildPlayerRecords(participantId, rows), {
      headers: { "Cache-Control": "public, s-maxage=180, stale-while-revalidate=360" },
    })
  } catch (err) {
    console.error("[player-records] Error obteniendo récords", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "No se pudieron obtener los récords" }, { status: 500 })
  }
}
