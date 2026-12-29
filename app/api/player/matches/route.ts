import { NextRequest, NextResponse } from "next/server"
import { findParticipantId, loadMatchesPage } from "@/lib/matchHistory"
import { enforceRateLimit } from "@/lib/rateLimit"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"
import type { PlayerMatchesPage } from "@/types/MatchSummary"

/**
 * OBS-07 — Historial completo y paginado de un participante.
 *
 * Fuente única: `match_participants` en Neon (nunca Riot). Mismo criterio de periodo que el
 * resto del perfil: game_start_timestamp ∈ [inicio, fin) del torneo. Orden estable: más
 * reciente primero y, a igual inicio, por match_id. El cliente deduplica por matchId por si
 * la ingesta agrega partidas entre una página y la siguiente.
 */
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 20

const NAME_RE = /^[\p{L}\p{N} ._'-]{1,32}$/u
const TAG_RE = /^[\p{L}\p{N}]{2,8}$/u

function parseIntParam(value: string | null, fallback: number, min: number, max: number): number | null {
  if (value === null || value === "") return fallback
  if (!/^\d+$/.test(value)) return null
  const n = Number(value)
  return n < min || n > max ? null : n
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, { bucketId: "api:player:matches", limit: 60, windowMs: 60_000 })
  if (limited) return limited

  const { searchParams } = new URL(req.url)
  const gameName = (searchParams.get("gameName") ?? "").trim()
  const tagLine = (searchParams.get("tagLine") ?? "").trim()
  const offset = parseIntParam(searchParams.get("offset"), 0, 0, 10_000)
  const limit = parseIntParam(searchParams.get("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT)
  if (!NAME_RE.test(gameName) || !TAG_RE.test(tagLine) || offset === null || limit === null) {
    return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 })
  }

  const cfg = getEventConfig()

  try {
    const page = await withServerCache(
      eventCacheKey(`api:player-matches:${gameName.toLowerCase()}#${tagLine.toLowerCase()}:${offset}:${limit}`, cfg),
      120,
      async (): Promise<PlayerMatchesPage | null> => {
        const participantId = await findParticipantId(gameName, tagLine)
        return participantId ? loadMatchesPage(participantId, cfg, offset, limit) : null
      },
    )
    if (!page) return NextResponse.json({ error: "Jugador no registrado" }, { status: 404 })
    return NextResponse.json(page, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
    })
  } catch (err) {
    console.error("[player/matches] Error consultando el historial", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "No se pudo obtener el historial" }, { status: 500 })
  }
}
