import sql from "@/lib/db"
import { resolveParticipantStream } from "@/lib/streams/streamUrl"
import { mapWithConcurrency } from "@/lib/serverCache"
import { getStoredActiveGame, getStoredSoloQ } from "@/lib/liveStatus"
import { resolvePlatform } from "@/constants/regions"
import { calcRankValue } from "@/utils/calcRankValue"
import { compareByRank } from "@/utils/sortByRank"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import type { Rank } from "@/types/Rank"
import type { SoloQSnapshot } from "@/types/Closure"
import { mainRole } from "@/lib/leaderboardRole"
import { getEventSnapshotDateRange, toEventDateString, type EventConfig } from "@/constants/events"
import { loadSuspensionPeriods } from "@/lib/suspensionsServer"
import { isDuringSuspension } from "@/lib/suspensions"
import { isRemake } from "@/lib/matchRules"

/** Fila de partida de un participante con suspensiones (para descontar las partidas suspendidas). */
interface SuspendedMatchRow {
  match_id: string
  game_start_timestamp: number | string
  win: boolean
  game_duration: number | null
}

/**
 * RF-120 — Orden del ranking general: rango → división → LP (compareByRank) y, ante igualdad,
 * win rate exacto del torneo → victorias válidas (mismos criterios que el Campeón general).
 * Un empate exacto conserva el orden de inscripción SOLO para mostrar: no decide premios (la
 * asignación central lo deja pendiente de resolución).
 */
function compareTournamentRecord(a: ParticipantRow, b: ParticipantRow): number {
  const ga = a.tournament?.games ?? 0
  const gb = b.tournament?.games ?? 0
  const wa = a.tournament?.wins ?? 0
  const wb = b.tournament?.wins ?? 0
  const byRate = ga > 0 && gb > 0 ? wb * ga - wa * gb : (gb > 0 ? wb / gb : 0) - (ga > 0 ? wa / ga : 0)
  return byRate || wb - wa
}

const STREAK_LENGTH = 10

/** Rango congelado con la forma que entrega Riot. */
function frozenSoloQ(s: SoloQSnapshot | null) {
  return s ? { tier: s.tier, rank: s.rank, lp: s.lp, wins: s.wins, losses: s.losses } : null
}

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
  stream_url?: string | null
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

export interface LeaderboardBuildOptions {
  /**
   * RF-C6-14 — Rango definitivo por participante (cierre aprobado). Si se entrega, no se consulta
   * Riot (ni rango ni partida en curso): el ranking se arma con estos valores congelados.
   */
  frozen?: ReadonlyMap<string, SoloQSnapshot | null>
}

/** Filas del ranking general (RF-82/RF-120/RF-123), ordenadas. La ruta las cachea. */
export async function buildLeaderboardRows(cfg: EventConfig, options: LeaderboardBuildOptions = {}): Promise<ParticipantRow[]> {
  const startMs = cfg.start.getTime()
  const endMs = cfg.end.getTime()
  const { from, to } = getEventSnapshotDateRange(cfg)
  // "Hoy" en America/Santiago; fuera del periodo no hay snapshot del día que comparar.
  const today = toEventDateString(new Date())
  const todayInPeriod = today >= from && today <= to
  const [participants, todayRows, positionRows, recentRows, snapshotRows, suspensions] = await Promise.all([
    sql`
      SELECT
        id,
        game_name        AS "gameName",
        tag_line         AS "tagLine",
        alias,
        -- Ciclo 9: tolera la eliminación de twitch_username (usuario de Twitch desde stream_url).
        COALESCE(to_jsonb(participants) ->> 'twitch_username', substring(to_jsonb(participants) ->> 'stream_url' from '^https://www\\.twitch\\.tv/([a-z0-9_]+)$'), '') AS twitch,
        puuid,
        to_jsonb(participants) ->> 'region' AS region,
        to_jsonb(participants) ->> 'competition_status' AS competition_status,
        to_jsonb(participants) ->> 'prize_eligible' AS prize_eligible,
        to_jsonb(participants) ->> 'stream_url' AS stream_url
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
    loadSuspensionPeriods(),
  ])

  // RF-123 — Partidas iniciadas durante una suspensión: no cuentan en los totales del torneo.
  // Solo se consultan los participantes con suspensiones registradas (normalmente ninguno).
  const suspendedTotals = new Map<string, { games: number; wins: number }>()
  await Promise.all(
    participants
      .filter((p) => suspensions.byParticipant.has(p.id))
      .map(async (p) => {
        const periods = suspensions.byParticipant.get(p.id)
        const ms = (await sql`
          SELECT match_id, game_start_timestamp, win, kills, deaths, assists, champion_name, game_duration
          FROM match_participants
          WHERE participant_id = ${p.id}
            AND game_start_timestamp >= ${startMs}
            AND game_start_timestamp < ${endMs}
          ORDER BY game_start_timestamp ASC
        `) as SuspendedMatchRow[]
        const out = ms.filter((m) => !isRemake(m.game_duration) && isDuringSuspension(Number(m.game_start_timestamp), periods))
        suspendedTotals.set(p.id, { games: out.length, wins: out.filter((m) => m.win).length })
      }),
  )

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

      const frozen = options.frozen
      const [riotData, inGame] = frozen
        ? [{ puuid: p.puuid ?? "", riotId: key, soloQ: frozenSoloQ(frozen.get(p.id) ?? null) }, false]
        : await Promise.all([
            // Ciclo 9: rango y "en partida" desde Neon (los escriben los trabajos); nunca Riot por visita.
            getStoredSoloQ(p.gameName, p.tagLine, p.puuid).catch(() => ({
              puuid: p.puuid ?? "",
              riotId: key,
              soloQ: null,
            })),
            getStoredActiveGame(p.puuid).then((g) => g !== null),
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
      const suspended = suspendedTotals.get(p.id) ?? { games: 0, wins: 0 }
      const tournamentGames = pPositions.reduce((s, g) => s + Number(g.games), 0) - suspended.games
      const tournamentWins = pPositions.reduce((s, g) => s + Number(g.wins), 0) - suspended.wins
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
          stream: resolveParticipantStream(p.stream_url, p.twitch),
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
        // Partidas del torneo (match_participants dentro de [START, END), sin remakes ni
        // partidas jugadas durante una suspensión — RF-123), no de Riot.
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
    ) || compareTournamentRecord(a, b),
  )
}
