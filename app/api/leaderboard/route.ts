import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { mapWithConcurrency, withServerCache } from "@/lib/serverCache"
import { fetchRiotPlayerSoloQ } from "@/services/RiotServerService"
import { resolvePlatform } from "@/constants/regions"
import { fetchActiveGame } from "@/lib/spectator"
import { calcRankValue } from "@/utils/calcRankValue"
import { compareByRank } from "@/utils/sortByRank"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import type { Rank } from "@/types/Rank"
import { mainRole } from "@/lib/leaderboardRole"
import { eventCacheKey, getEventConfig, getEventSnapshotDateRange, toEventDateString } from "@/constants/events"

const STREAK_LENGTH = 10

interface ParticipantDBRow {
  id: string
  gameName: string
  tagLine: string
  alias: string
  twitch: string
  puuid: string | null
  region: string | null
  competition_status: string | null
  prize_eligible: string | null
}

interface TodayRow {
  game_name: string
  tag_line: string
  rank_value: number
}

/** RF-82: partidas agregadas por participante y posición (en vez de una fila por partida). */
interface PositionAggRow {
  participant_id: string
  team_position: string | null
  games: number
  wins: number
  last_ts: number | string
}

/** RF-82: solo las últimas STREAK_LENGTH partidas de cada participante. */
interface RecentRow {
  participant_id: string
  win: boolean
}

interface SnapshotInsightRow {
  game_name: string
  tag_line: string
  rank_value: number
}

export async function GET() {
  const cfg = getEventConfig()
  const startMs = cfg.start.getTime()
  const endMs = cfg.end.getTime()
  const { from, to } = getEventSnapshotDateRange(cfg)
  // "Hoy" en America/Santiago; fuera del periodo no hay snapshot del día que comparar.
  const today = toEventDateString(new Date())
  const todayInPeriod = today >= from && today <= to
  const rows = await withServerCache(eventCacheKey(`api:leaderboard:all:${today}`, cfg), 60, async () => {
    const [participants, todayRows, positionRows, recentRows, snapshotRows] = await Promise.all([
      sql`
        SELECT
          id,
          game_name        AS "gameName",
          tag_line         AS "tagLine",
          alias,
          COALESCE(twitch_username, '') AS twitch,
          puuid,
          to_jsonb(participants) ->> 'region' AS region,
          to_jsonb(participants) ->> 'competition_status' AS competition_status,
          to_jsonb(participants) ->> 'prize_eligible' AS prize_eligible
        FROM participants
        WHERE active = true
        ORDER BY created_at ASC
      ` as unknown as Promise<ParticipantDBRow[]>,
      sql`
        SELECT p.game_name, p.tag_line, rs.rank_value
        FROM rank_snapshots rs
        JOIN participants p ON p.id = rs.participant_id
        WHERE p.active = true AND rs.snapshot_date = ${today}::date AND ${todayInPeriod}::boolean
      ` as unknown as Promise<TodayRow[]>,
      // RF-82: antes se descargaba una fila por partida de todos los participantes. Ahora la base
      // agrega por posición (totales y rol) y entrega solo las últimas 10 partidas (racha).
      sql`
        SELECT mp.participant_id, mp.team_position, COUNT(*)::int AS games,
               SUM(CASE WHEN mp.win THEN 1 ELSE 0 END)::int AS wins,
               MAX(mp.game_start_timestamp) AS last_ts
        FROM match_participants mp
        JOIN participants p ON p.id = mp.participant_id
        WHERE p.active = true
          AND mp.game_start_timestamp >= ${startMs}
          AND mp.game_start_timestamp < ${endMs}
          AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
        GROUP BY mp.participant_id, mp.team_position
      ` as unknown as Promise<PositionAggRow[]>,
      sql`
        SELECT participant_id, win FROM (
          SELECT mp.participant_id, mp.win,
                 ROW_NUMBER() OVER (PARTITION BY mp.participant_id ORDER BY mp.game_start_timestamp DESC, mp.match_id DESC) AS rn
          FROM match_participants mp
          JOIN participants p ON p.id = mp.participant_id
          WHERE p.active = true
            AND mp.game_start_timestamp >= ${startMs}
            AND mp.game_start_timestamp < ${endMs}
            AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
        ) recent
        WHERE rn <= ${STREAK_LENGTH}
        ORDER BY participant_id, rn
      ` as unknown as Promise<RecentRow[]>,
      sql`
        SELECT p.game_name, p.tag_line, rs.rank_value
        FROM rank_snapshots rs
        JOIN participants p ON p.id = rs.participant_id
        WHERE p.active = true
          AND rs.snapshot_date >= ${from}::date
          AND rs.snapshot_date <= ${to}::date
        ORDER BY rs.snapshot_date ASC
      ` as unknown as Promise<SnapshotInsightRow[]>,
    ])

    const todayMap: Record<string, number> = {}
    for (const r of todayRows) {
      todayMap[`${r.game_name}#${r.tag_line}`] = r.rank_value
    }

    const positionsByPlayer = new Map<string, PositionAggRow[]>()
    for (const row of positionRows) {
      if (!positionsByPlayer.has(row.participant_id)) positionsByPlayer.set(row.participant_id, [])
      positionsByPlayer.get(row.participant_id)!.push(row)
    }
    const recentByPlayer = new Map<string, boolean[]>()
    for (const row of recentRows) {
      if (!recentByPlayer.has(row.participant_id)) recentByPlayer.set(row.participant_id, [])
      recentByPlayer.get(row.participant_id)!.push(row.win)
    }

    const snapshotsByPlayer = new Map<string, SnapshotInsightRow[]>()
    for (const row of snapshotRows) {
      const key = `${row.game_name}#${row.tag_line}`
      if (!snapshotsByPlayer.has(key)) snapshotsByPlayer.set(key, [])
      snapshotsByPlayer.get(key)!.push(row)
    }

    const assembled: ParticipantRow[] = await mapWithConcurrency(
      participants,
      4,
      async (p) => {
        const key = `${p.gameName}#${p.tagLine}`
        const platform = resolvePlatform(p.region)

        const [riotData, inGame] = await Promise.all([
          fetchRiotPlayerSoloQ(p.gameName, p.tagLine, p.puuid, platform).catch(() => ({
            puuid: p.puuid ?? "",
            riotId: key,
            soloQ: null,
          })),
          fetchActiveGame(p.puuid, platform).then((g) => g !== null),
        ])

        let lpToday: number | null = null
        const snapshotRankValue = todayMap[key] ?? null
        if (snapshotRankValue !== null && riotData.soloQ) {
          const currentRankValue = calcRankValue(
            riotData.soloQ.tier,
            riotData.soloQ.rank,
            riotData.soloQ.lp,
          )
          lpToday = currentRankValue - snapshotRankValue
        }

        const pPositions = positionsByPlayer.get(p.id) ?? []
        const tournamentGames = pPositions.reduce((s, g) => s + Number(g.games), 0)
        const tournamentWins = pPositions.reduce((s, g) => s + Number(g.wins), 0)
        const pSnapshots = snapshotsByPlayer.get(key) ?? []
        let lpUpDays = 0
        let lpDownDays = 0
        for (let i = 1; i < pSnapshots.length; i++) {
          const delta = pSnapshots[i].rank_value - pSnapshots[i - 1].rank_value
          if (delta > 0) lpUpDays++
          else if (delta < 0) lpDownDays++
        }

        return {
          base: {
            alias: p.alias,
            gameName: p.gameName,
            tagLine: p.tagLine,
            twitch: p.twitch,
            region: platform,
            competitionStatus: p.competition_status ?? "active",
            prizeEligible: p.prize_eligible !== "false",
          },
          // RF-109: sin PUUID (dato técnico interno, no lo usa el frontend).
          data: {
            riotId: riotData.riotId,
            soloQ: riotData.soloQ
              ? {
                  tier: riotData.soloQ.tier,
                  rank: riotData.soloQ.rank,
                  lp: riotData.soloQ.lp,
                  wins: riotData.soloQ.wins,
                  losses: riotData.soloQ.losses,
                }
              : null,
          },
          online: false,
          lpToday,
          role: mainRole(pPositions.map((g) => ({ ...g, games: Number(g.games) }))),
          streak: (recentByPlayer.get(p.id) ?? []).slice(0, STREAK_LENGTH),
          lpUpDays,
          lpDownDays,
          inGame,
          // Partidas del torneo (match_participants dentro de [START, END)), no de Riot.
          tournament: {
            games: tournamentGames,
            wins: tournamentWins,
            losses: tournamentGames - tournamentWins,
          },
        }
      },
    )

    return assembled.sort((a, b) =>
      compareByRank(
        {
          tier: a.data.soloQ?.tier ?? null,
          rank: (a.data.soloQ?.rank as Rank) ?? null,
          lp: a.data.soloQ?.lp ?? 0,
        },
        {
          tier: b.data.soloQ?.tier ?? null,
          rank: (b.data.soloQ?.rank as Rank) ?? null,
          lp: b.data.soloQ?.lp ?? 0,
        },
      ),
    )
  })

  return NextResponse.json(rows, {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
  })
}
