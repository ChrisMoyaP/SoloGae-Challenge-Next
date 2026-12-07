import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { mapWithConcurrency, withServerCache } from "@/lib/serverCache"

import { resolvePlatform } from "@/constants/regions"
import { fetchActiveGame } from "@/lib/spectator"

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
        // RF-77: consulta compartida con ranking y partidas en vivo (caché de 30 s por PUUID).
        return [key, (await fetchActiveGame(row.puuid, resolvePlatform(row.region))) !== null] as const
      }
    )

    return Object.fromEntries(entries)
  })

  return NextResponse.json(map, {
    headers: { "Cache-Control": "public, s-maxage=45, stale-while-revalidate=90" },
  })
}
