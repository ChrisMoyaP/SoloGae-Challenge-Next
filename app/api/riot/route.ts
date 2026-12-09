import { NextRequest, NextResponse } from "next/server"
import { enforceRateLimit } from "@/lib/rateLimit"
import { findParticipantByRiotId } from "@/lib/participantLookup"
import { fetchRiotPlayerSoloQ } from "@/services/RiotServerService"
import { resolvePlatform } from "@/constants/regions"
import { toPublicRiotPlayer } from "@/types/RiotPlayer"

export async function GET(request: NextRequest) {
  const limited = enforceRateLimit(request, { bucketId: "api:riot", limit: 60, windowMs: 60_000 })
  if (limited) return limited

  const { searchParams } = new URL(request.url)
  const gameName = searchParams.get("gameName")
  const tagLine = searchParams.get("tagLine")

  if (!gameName || !tagLine) {
    return NextResponse.json(
      { error: "gameName y tagLine son requeridos" },
      { status: 400 }
    )
  }

  if (!process.env.RIOT_API_KEY) {
    console.error("RIOT_API_KEY no está configurada")
    return NextResponse.json(
      { error: "Error de configuración del servidor" },
      { status: 500 }
    )
  }

  try {
    // Solo participantes registrados: evita usar la clave de Riot como proxy abierto.
    const participant = await findParticipantByRiotId(gameName, tagLine)
    if (!participant) {
      return NextResponse.json(
        { error: "Jugador no registrado en SoloGae" },
        { status: 404 }
      )
    }

    const response = await fetchRiotPlayerSoloQ(gameName, tagLine, participant.puuid, resolvePlatform(participant.region))
    // RF-109: sin PUUID.
    return NextResponse.json(toPublicRiotPlayer(response), {
      headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=240" },
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.error("Error en /api/riot:", msg)

    if (msg.includes("429")) {
      return NextResponse.json(
        { error: "Riot limitó temporalmente las consultas. Inténtalo más tarde." },
        { status: 429 }
      )
    }

    return NextResponse.json(
      { error: "Error al obtener datos del jugador" },
      { status: 500 }
    )
  }
}
