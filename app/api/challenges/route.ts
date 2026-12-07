import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig, type EventConfig } from "@/constants/events"
import { buildChallenges, drawEventKey, riotIdKey, type ChallengeMatchRow } from "@/lib/challenges"
import type { ChallengesResponse, PrizeDrawRecord } from "@/types/Challenges"

/**
 * Clasificaciones de desafíos calculadas desde la base (RF-61, RF-66…RF-72).
 * No consulta Riot: solo partidas ya ingeridas dentro del periodo del torneo.
 *
 * Columnas administrativas (RF-71) y región (RF-02) se leen con to_jsonb(p) ->> …, de modo que
 * la ruta funciona antes y después de aplicar las migraciones (valores por defecto: activo,
 * elegible, LA2). Nunca se expone información de sanciones (motivos o notas).
 */

interface DrawRow {
  category: string
  candidates: { gameName?: string; tagLine?: string; alias?: string }[] | null
  winner_game_name: string
  winner_tag_line: string
  method: string
  verification: string
  drawn_at: string | Date
}

/** Sorteo registrado de El Constante. Si la tabla aún no existe (sin migración) → null. */
async function loadConstantDraw(cfg: EventConfig): Promise<PrizeDrawRecord | null> {
  try {
    const rows = (await sql`
      SELECT category, candidates, winner_game_name, winner_tag_line, method, verification, drawn_at
      FROM prize_draws
      WHERE category = 'constant' AND event_key = ${drawEventKey(cfg)}
      LIMIT 1
    `) as DrawRow[]
    const r = rows[0]
    if (!r) return null
    return {
      category: r.category,
      candidates: (Array.isArray(r.candidates) ? r.candidates : []).map((c) => ({
        key: riotIdKey(String(c.gameName ?? ""), String(c.tagLine ?? "")),
        alias: String(c.alias ?? c.gameName ?? ""),
      })),
      winnerKey: riotIdKey(r.winner_game_name, r.winner_tag_line),
      method: r.method,
      verification: r.verification,
      drawnAt: new Date(r.drawn_at).toISOString(),
    }
  } catch {
    // 42P01 (tabla inexistente) u otro error: sin sorteo registrado. No bloquea los desafíos.
    return null
  }
}

export async function GET() {
  const cfg = getEventConfig()
  const startMs = cfg.start.getTime()
  const endMs = cfg.end.getTime()

  try {
    const body = await withServerCache(eventCacheKey("api:challenges", cfg), 120, async (): Promise<ChallengesResponse> => {
      const rows = (await sql`
        SELECT
          p.alias,
          p.game_name,
          p.tag_line,
          p.twitch_username,
          to_jsonb(p) ->> 'region' AS region,
          to_jsonb(p) ->> 'competition_status' AS competition_status,
          to_jsonb(p) ->> 'prize_eligible' AS prize_eligible,
          mp.match_id,
          mp.game_start_timestamp,
          mp.game_duration,
          mp.champion_name,
          mp.win,
          mp.kills,
          mp.deaths,
          mp.assists
        FROM participants p
        LEFT JOIN match_participants mp
          ON mp.participant_id = p.id
         AND mp.game_start_timestamp >= ${startMs}
         AND mp.game_start_timestamp < ${endMs}
        WHERE p.active = true
        ORDER BY mp.game_start_timestamp ASC NULLS FIRST
      `) as ChallengeMatchRow[]
      const constantDraw = await loadConstantDraw(cfg)
      return { generatedAt: new Date().toISOString(), ...buildChallenges(rows, { cfg, nowMs: Date.now(), constantDraw }) }
    })

    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=240" },
    })
  } catch (err) {
    console.error("[challenges] Error calculando desafíos", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "No se pudieron calcular los desafíos" }, { status: 500 })
  }
}
