import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig, type EventConfig } from "@/constants/events"
import { buildChallenges, drawEventKey, riotIdKey, type ChallengeMatchRow } from "@/lib/challenges"
import { loadSuspensionPeriods } from "@/lib/suspensionsServer"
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

/**
 * Registros administrativos del periodo (tabla prize_draws, sin migración nueva):
 * - `constant`: sorteo verificable de El Constante (RF-72/RF-122).
 * - `champion` / `perseverance`: resolución administrativa explícita de un empate que persiste
 *   tras todos los desempates (RF-120/RF-122). Se registran con scripts/admin/draw-record.mjs.
 * Si la tabla aún no existe (sin migración) → sin registros.
 */
async function loadPrizeRecords(cfg: EventConfig): Promise<PrizeDrawRecord[]> {
  try {
    const rows = (await sql`
      SELECT category, candidates, winner_game_name, winner_tag_line, method, verification, drawn_at
      FROM prize_draws
      WHERE event_key = ${drawEventKey(cfg)} AND category IN ('constant', 'champion', 'perseverance')
    `) as DrawRow[]
    return rows.map((r) => ({
      category: r.category,
      candidates: (Array.isArray(r.candidates) ? r.candidates : []).map((c) => ({
        key: riotIdKey(String(c.gameName ?? ""), String(c.tagLine ?? "")),
        alias: String(c.alias ?? c.gameName ?? ""),
      })),
      winnerKey: riotIdKey(r.winner_game_name, r.winner_tag_line),
      method: r.method,
      verification: r.verification,
      drawnAt: new Date(r.drawn_at).toISOString(),
    }))
  } catch {
    // 42P01 (tabla inexistente) u otro error: sin registros. No bloquea los desafíos.
    return []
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
          p.id AS participant_id,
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
      const [records, suspensions] = await Promise.all([loadPrizeRecords(cfg), loadSuspensionPeriods()])
      return {
        generatedAt: new Date().toISOString(),
        ...buildChallenges(rows, { cfg, nowMs: Date.now(), records, suspensions: suspensions.byParticipant }),
      }
    })

    return NextResponse.json(body, {
      headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=240" },
    })
  } catch (err) {
    console.error("[challenges] Error calculando desafíos", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "No se pudieron calcular los desafíos" }, { status: 500 })
  }
}
