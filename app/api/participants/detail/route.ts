import { NextRequest, NextResponse } from "next/server"
import sql from "@/lib/db"
import { calcKda } from "@/utils/kda"
import { toMatchSummary, type StoredMatchRow } from "@/lib/matchHistory"
import { enforceRateLimit } from "@/lib/rateLimit"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"

const MATCH_LIMIT = 20

interface StatsRow {
  games: number
  wins: number
  avg_kills: number | null
  avg_deaths: number | null
  total_kills: number | null
  total_deaths: number | null
  total_assists: number | null
  avg_assists: number | null
  avg_kp: number | null
  avg_dpm: number | null
  avg_cs_per_min: number | null
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, { bucketId: "api:participants:detail", limit: 45, windowMs: 60_000 })
  if (limited) return limited

  const { searchParams } = new URL(req.url)
  const gameName = searchParams.get("gameName") ?? ""
  const tagLine  = searchParams.get("tagLine")  ?? ""

  if (!gameName || !tagLine) {
    return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 })
  }

  const cfg = getEventConfig()
  const startMs = cfg.start.getTime()
  const endMs = cfg.end.getTime()
  const cacheKey = eventCacheKey(`api:participants:detail:${gameName.toLowerCase()}#${tagLine.toLowerCase()}`, cfg)
  const payload = await withServerCache(cacheKey, 180, async () => {
    // CS = súbditos + monstruos de jungla; las partidas sin ese dato quedan fuera del promedio (NULL), no cuentan como 0.
    const [matchRows, statsRows] = await Promise.all([
      sql`
        SELECT mp.match_id, mp.game_start_timestamp, mp.game_duration, mp.champion_name, mp.win,
               mp.kills, mp.deaths, mp.assists, mp.team_id, mp.team_position, mp.total_minions_killed,
               mp.kill_participation, mp.damage_per_minute, mp.keystone_id,
               mp.item0, mp.item1, mp.item2, mp.item3, mp.item4, mp.item5, mp.end_context, mp.participants_json
        FROM match_participants mp
        JOIN participants p ON p.id = mp.participant_id
        WHERE LOWER(p.game_name) = LOWER(${gameName}) AND LOWER(p.tag_line) = LOWER(${tagLine})
          AND p.active = true
          AND mp.game_start_timestamp >= ${startMs}
          AND mp.game_start_timestamp < ${endMs}
        ORDER BY mp.game_start_timestamp DESC
        LIMIT ${MATCH_LIMIT}
      ` as unknown as Promise<StoredMatchRow[]>,
      sql`
        SELECT
          COUNT(*)::int AS games,
          SUM(CASE WHEN mp.win THEN 1 ELSE 0 END)::int AS wins,
          SUM(mp.kills)::int AS total_kills,
          SUM(mp.deaths)::int AS total_deaths,
          SUM(mp.assists)::int AS total_assists,
          AVG(mp.kills)::float AS avg_kills,
          AVG(mp.deaths)::float AS avg_deaths,
          AVG(mp.assists)::float AS avg_assists,
          AVG(mp.kill_participation)::float AS avg_kp,
          AVG(mp.damage_per_minute)::float AS avg_dpm,
          AVG((mp.total_minions_killed + cs.neutral) / NULLIF(mp.game_duration, 0) * 60)::float AS avg_cs_per_min
        FROM match_participants mp
        JOIN participants p ON p.id = mp.participant_id
        LEFT JOIN LATERAL (
          SELECT (e -> 'stats' ->> 'neutralMinionsKilled')::float AS neutral
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(mp.participants_json) = 'array' THEN mp.participants_json ELSE '[]'::jsonb END) e
          WHERE e ->> 'championName' = mp.champion_name AND (e ->> 'teamId')::int = mp.team_id
          LIMIT 1
        ) cs ON true
        WHERE LOWER(p.game_name) = LOWER(${gameName}) AND LOWER(p.tag_line) = LOWER(${tagLine})
          AND p.active = true
          AND mp.game_start_timestamp >= ${startMs}
          AND mp.game_start_timestamp < ${endMs}
          AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
      ` as unknown as Promise<StatsRow[]>,
    ])

    const matches = matchRows.map(toMatchSummary)

    const s = statsRows[0]
    const games = s?.games ?? 0
    const wins  = s?.wins ?? 0
    const avgKills   = s?.avg_kills   ?? 0
    const avgDeaths  = s?.avg_deaths  ?? 0
    const avgAssists = s?.avg_assists ?? 0

    return {
      matches,
      stats: {
        games,
        wins,
        losses: games - wins,
        avgKills,
        avgDeaths,
        avgAssists,
        // RF-61: KDA acumulado sobre totales (antes: cociente de promedios; con 0 muertes daba K+A promedio).
        avgKda: calcKda({ kills: s?.total_kills ?? 0, deaths: s?.total_deaths ?? 0, assists: s?.total_assists ?? 0 }),
        avgKillParticipation: s?.avg_kp ?? null,
        avgDamagePerMinute:   s?.avg_dpm ?? null,
        avgCsPerMinute:       s?.avg_cs_per_min ?? null,
      },
    }
  })

  return NextResponse.json(payload, {
    headers: { "Cache-Control": "public, s-maxage=180, stale-while-revalidate=360" },
  })
}
