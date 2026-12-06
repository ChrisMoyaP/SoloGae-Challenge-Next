import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { mapWithConcurrency, withServerCache } from "@/lib/serverCache"

import { platformHost, resolvePlatform } from "@/constants/regions"

function riotHeaders() {
  return { "X-Riot-Token": process.env.RIOT_API_KEY ?? "" }
}

interface ParticipantRow {
  game_name: string
  tag_line: string
  puuid: string | null
  region: string | null
}

export async function GET() {
  const map = await withServerCache("api:riot:active-game", 45, async () => {
    const rows = await sql`
      SELECT p.game_name, p.tag_line, p.puuid, to_jsonb(p) ->> 'region' AS region FROM participants p WHERE p.active = true
    ` as ParticipantRow[]

    const entries = await mapWithConcurrency(
      rows,
      4,
      async (row) => {
        const key = `${row.game_name}#${row.tag_line}`
        if (!row.puuid) return [key, false] as const

        try {
          const res = await fetch(
            `${platformHost(resolvePlatform(row.region))}/lol/spectator/v5/active-games/by-summoner/${encodeURIComponent(row.puuid)}`,
            { headers: riotHeaders(), next: { revalidate: 30 } }
          )
          return [key, res.ok] as const
        } catch {
          return [key, false] as const
        }
      }
    )

    return Object.fromEntries(entries)
  })

  return NextResponse.json(map, {
    headers: { "Cache-Control": "public, s-maxage=45, stale-while-revalidate=90" },
  })
}
