import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { calcRankValue } from "@/utils/calcRankValue"
import { withServerCache } from "@/lib/serverCache"
import { getStoredSoloQ } from "@/lib/liveStatus"
import { isPrizeEligible, parseBool, parseCompetitionStatus } from "@/lib/eligibility"
import { predictShares, type PredictionDay } from "@/lib/prediction"
import { EVENT_TIME_ZONE, eventCacheKey, getEventConfig, getPredictionSnapshotWindow, toEventDateString } from "@/constants/events"
import type { PredictionEntry } from "@/types/Prediction"

interface ParticipantDB {
  id: string
  game_name: string
  tag_line: string
  alias: string
  puuid: string | null
  competition_status: string | null
  prize_eligible: string | null
  twitch_username: string | null
}

interface DayRow {
  participant_id: string
  games: number
  wins: number
  first_ts: number | string
  last_ts: number | string
}

interface BaselineRow {
  participant_id: string
  snapshot_date: string
  rank_value: number
}

/**
 * RF-02 (ciclo 10) — Datos de la estimación, todos desde Neon (nunca Riot). El modelo está en
 * src/lib/prediction.ts: aquí solo se reúnen rango actual, primer snapshot de los últimos 7 días
 * (RF-80) y partidas válidas del torneo agrupadas por día de Chile.
 */
export async function GET() {
  const cfg = getEventConfig()
  const nowMs = Date.now()
  const today = toEventDateString(new Date(nowMs))
  const window7 = getPredictionSnapshotWindow(today, cfg)
  const final = await withServerCache(eventCacheKey(`api:prediction:result:${today}`, cfg), 300, async (): Promise<PredictionEntry[]> => {
    const [participants, dayRows, baselines] = await Promise.all([
      sql`
        SELECT p.id, p.game_name, p.tag_line, p.alias, p.puuid,
               to_jsonb(p) ->> 'competition_status' AS competition_status,
               to_jsonb(p) ->> 'prize_eligible' AS prize_eligible,
               to_jsonb(p) ->> 'twitch_username' AS twitch_username
        FROM participants p
        WHERE p.active = true
      ` as unknown as Promise<ParticipantDB[]>,
      sql`
        SELECT participant_id, COUNT(*)::int AS games, SUM(CASE WHEN win THEN 1 ELSE 0 END)::int AS wins,
               MIN(game_start_timestamp) AS first_ts, MAX(game_start_timestamp) AS last_ts
        FROM match_participants
        WHERE game_start_timestamp >= ${cfg.start.getTime()}
          AND game_start_timestamp < ${cfg.end.getTime()}
          AND (game_duration IS NULL OR game_duration >= 300)
        GROUP BY participant_id, (to_timestamp(game_start_timestamp / 1000.0) AT TIME ZONE ${EVENT_TIME_ZONE})::date
        ORDER BY participant_id, first_ts
      ` as unknown as Promise<DayRow[]>,
      sql`
        SELECT DISTINCT ON (participant_id) participant_id, snapshot_date::text AS snapshot_date, rank_value
        FROM rank_snapshots
        WHERE snapshot_date >= ${window7.from}::date
          AND snapshot_date <= ${window7.to}::date
        ORDER BY participant_id, snapshot_date ASC
      ` as unknown as Promise<BaselineRow[]>,
    ])

    const daysById = new Map<string, PredictionDay[]>()
    for (const r of dayRows) {
      const list = daysById.get(r.participant_id) ?? []
      list.push({ games: Number(r.games), wins: Number(r.wins), firstMs: Number(r.first_ts), lastMs: Number(r.last_ts) })
      daysById.set(r.participant_id, list)
    }
    const baselineById = new Map(baselines.map((b) => [b.participant_id, b]))

    // Solo quienes pueden ganar (mismo criterio administrativo que el Campeón general).
    const eligible = participants.filter((p) =>
      isPrizeEligible({
        competitionStatus: parseCompetitionStatus(p.competition_status),
        prizeEligible: parseBool(p.prize_eligible, true),
        retiredMarker: p.twitch_username === "RETIRADO",
      }),
    )
    const inputs = await Promise.all(
      eligible.map(async (p) => {
        const soloQ = (await getStoredSoloQ(p.game_name, p.tag_line, p.puuid).catch(() => null))?.soloQ ?? null
        const b = baselineById.get(p.id)
        const span = b ? (Date.parse(window7.to) - Date.parse(b.snapshot_date)) / 86_400_000 : 0
        return {
          rankValue: soloQ ? calcRankValue(soloQ.tier, soloQ.rank, soloQ.lp) : null,
          // Con un snapshot solo de hoy no hay evolución que medir.
          baseline: b && span > 0 ? { rankValue: Number(b.rank_value), days: span } : null,
          days: daysById.get(p.id) ?? [],
        }
      }),
    )
    const shares = predictShares(inputs, cfg, nowMs)

    return eligible
      .map((p, i) => {
        const games = inputs[i].days.reduce((s, d) => s + d.games, 0)
        const wins = inputs[i].days.reduce((s, d) => s + d.wins, 0)
        return { alias: p.alias, gameName: p.game_name, tagLine: p.tag_line, pct: shares[i], winrate: games > 0 ? (wins / games) * 100 : 0 }
      })
      .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1))
  })

  return NextResponse.json(final, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
  })
}
