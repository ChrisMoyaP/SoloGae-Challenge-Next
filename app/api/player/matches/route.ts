import { NextRequest, NextResponse } from "next/server"
import sql from "@/lib/db"
import { toTeamMembers } from "@/lib/publicDto"
import { enforceRateLimit } from "@/lib/rateLimit"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"
import type { MatchSummary, PlayerMatchesPage } from "@/types/MatchSummary"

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

interface MatchRow {
  match_id: string
  game_start_timestamp: string | number
  game_duration: number
  champion_name: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  team_position: string | null
  total_minions_killed: number
  kill_participation: number | null
  damage_per_minute: number | null
  keystone_id: number | null
  item0: number | null; item1: number | null; item2: number | null
  item3: number | null; item4: number | null; item5: number | null
  participants_json: Parameters<typeof toTeamMembers>[0]
}

function parseIntParam(value: string | null, fallback: number, min: number, max: number): number | null {
  if (value === null || value === "") return fallback
  if (!/^\d+$/.test(value)) return null
  const n = Number(value)
  return n < min || n > max ? null : n
}

function toMatchSummary(m: MatchRow): MatchSummary {
  return {
    matchId: m.match_id,
    win: m.win,
    championName: m.champion_name,
    kills: m.kills,
    deaths: m.deaths,
    assists: m.assists,
    duration: m.game_duration,
    teamPosition: m.team_position ?? "",
    totalMinionsKilled: m.total_minions_killed,
    item0: m.item0 ?? 0, item1: m.item1 ?? 0, item2: m.item2 ?? 0,
    item3: m.item3 ?? 0, item4: m.item4 ?? 0, item5: m.item5 ?? 0,
    killParticipation: m.kill_participation,
    damagePerMinute: m.damage_per_minute,
    keystoneId: m.keystone_id,
    gameStartTimestamp: Number(m.game_start_timestamp),
    participants: toTeamMembers(m.participants_json),
  }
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
  const startMs = cfg.start.getTime()
  const endMs = cfg.end.getTime()

  try {
    const page = await withServerCache(
      eventCacheKey(`api:player-matches:${gameName.toLowerCase()}#${tagLine.toLowerCase()}:${offset}:${limit}`, cfg),
      120,
      async (): Promise<PlayerMatchesPage | null> => {
        const participant = (await sql`
          SELECT id FROM participants
          WHERE LOWER(game_name) = LOWER(${gameName}) AND LOWER(tag_line) = LOWER(${tagLine})
          LIMIT 1
        `) as { id: string }[]
        if (participant.length === 0) return null
        const pid = participant[0].id

        const [rows, totals] = await Promise.all([
          sql`
            SELECT match_id, game_start_timestamp, game_duration, champion_name, win, kills, deaths, assists,
                   team_position, total_minions_killed, kill_participation, damage_per_minute, keystone_id,
                   item0, item1, item2, item3, item4, item5, participants_json
            FROM match_participants
            WHERE participant_id = ${pid}
              AND game_start_timestamp >= ${startMs}
              AND game_start_timestamp < ${endMs}
            ORDER BY game_start_timestamp DESC, match_id DESC
            LIMIT ${limit} OFFSET ${offset}
          ` as unknown as Promise<MatchRow[]>,
          sql`
            SELECT COUNT(*)::int AS total
            FROM match_participants
            WHERE participant_id = ${pid}
              AND game_start_timestamp >= ${startMs}
              AND game_start_timestamp < ${endMs}
          ` as unknown as Promise<{ total: number }[]>,
        ])
        const total = Number(totals[0]?.total ?? 0)
        return { matches: rows.map(toMatchSummary), total, offset, limit, hasMore: offset + rows.length < total }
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
