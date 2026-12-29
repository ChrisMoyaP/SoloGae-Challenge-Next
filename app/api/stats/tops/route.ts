import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { calcKda } from "@/utils/kda"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"

const TOP_N = 5

interface AggRow {
  alias: string
  game_name: string
  tag_line: string
  games: number
  total_kills: number
  total_deaths: number
  total_assists: number
  avg_cs_per_min: number | null
}

interface TopEntry {
  alias: string
  gameName: string
  tagLine: string
  games: number
  value: number
}

function topBy(rows: AggRow[], valueOf: (r: AggRow) => number): TopEntry[] {
  return rows
    .map((r) => ({
      alias: r.alias,
      gameName: r.game_name,
      tagLine: r.tag_line,
      games: r.games,
      value: valueOf(r),
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, TOP_N)
}

export async function GET() {
  const cfg = getEventConfig()
  const startMs = cfg.start.getTime()
  const endMs = cfg.end.getTime()
  const payload = await withServerCache(eventCacheKey("api:stats:tops", cfg), 300, async () => {
    // CS = súbditos + monstruos de jungla; las partidas sin ese dato no entran al promedio (NULL, no 0).
    const rows = await sql`
      SELECT
        p.alias, p.game_name, p.tag_line,
        COUNT(*)::int AS games,
        SUM(mp.kills)::int AS total_kills,
        SUM(mp.deaths)::int AS total_deaths,
        SUM(mp.assists)::int AS total_assists,
        AVG((mp.total_minions_killed + cs.neutral) / NULLIF(mp.game_duration, 0) * 60)::float AS avg_cs_per_min
      FROM match_participants mp
      JOIN participants p ON p.id = mp.participant_id
      LEFT JOIN LATERAL (
          SELECT (e -> 'stats' ->> 'neutralMinionsKilled')::float AS neutral
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(mp.participants_json) = 'array' THEN mp.participants_json ELSE '[]'::jsonb END) e
          WHERE e ->> 'championName' = mp.champion_name AND (e ->> 'teamId')::int = mp.team_id
          LIMIT 1
        ) cs ON true
      WHERE p.active = true
        AND mp.game_start_timestamp >= ${startMs}
        AND mp.game_start_timestamp < ${endMs}
        AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
      GROUP BY p.id, p.alias, p.game_name, p.tag_line
    ` as unknown as AggRow[]

    return {
      kills:       topBy(rows, (r) => r.total_kills),
      deaths:      topBy(rows, (r) => r.total_deaths),
      assists:     topBy(rows, (r) => r.total_assists),
      csPerMinute: topBy(rows.filter((r) => r.avg_cs_per_min !== null), (r) => r.avg_cs_per_min!),
      kda:         topBy(rows, (r) => calcKda({ kills: r.total_kills, deaths: r.total_deaths, assists: r.total_assists })),
    }
  })

  return NextResponse.json(payload, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
  })
}
