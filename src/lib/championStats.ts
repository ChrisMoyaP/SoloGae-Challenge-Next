import sql from "@/lib/db"
import type { EventConfig } from "@/constants/events"
import { compareSpecialist } from "@/lib/challenges"
import { calcKda } from "@/utils/kda"
import type { ChampionStats } from "@/types/ChampionStats"

/** Totales de un participante con un campeón. */
export interface ChampionTotalsRow {
  participant_id: string
  alias: string
  game_name: string
  tag_line: string
  champion_name: string
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
}

export interface ChampionAveragesRow {
  champion_name: string
  games: number
  avg_cs_per_min: number | null
  avg_gold_per_min: number | null
  penta_kills: number | null
  /** Partidas con el dato de pentakills guardado. */
  penta_games: number
}

/** Totales por participante y campeón de todo el torneo (sin remakes): base de los puestos. */
export async function loadChampionTotals(cfg: EventConfig): Promise<ChampionTotalsRow[]> {
  return (await sql`
    SELECT mp.participant_id, p.alias, p.game_name, p.tag_line, mp.champion_name, COUNT(*)::int AS games,
           SUM(CASE WHEN mp.win THEN 1 ELSE 0 END)::int AS wins,
           SUM(mp.kills)::int AS kills, SUM(mp.deaths)::int AS deaths, SUM(mp.assists)::int AS assists
    FROM match_participants mp
    JOIN participants p ON p.id = mp.participant_id
    WHERE p.active = true
      AND mp.game_start_timestamp >= ${cfg.start.getTime()}
      AND mp.game_start_timestamp < ${cfg.end.getTime()}
      AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
    GROUP BY mp.participant_id, p.alias, p.game_name, p.tag_line, mp.champion_name
  `) as ChampionTotalsRow[]
}

/** CS, oro y pentakills propios. Las partidas sin el dato quedan fuera del promedio (NULL), no cuentan como 0. */
export async function loadChampionAverages(participantId: string, cfg: EventConfig): Promise<ChampionAveragesRow[]> {
  return (await sql`
    SELECT mp.champion_name, COUNT(*)::int AS games,
           AVG((mp.total_minions_killed + own.neutral) / NULLIF(mp.game_duration, 0) * 60)::float AS avg_cs_per_min,
           AVG(own.gold / NULLIF(mp.game_duration, 0) * 60)::float AS avg_gold_per_min,
           SUM(own.pentas)::int AS penta_kills,
           COUNT(own.pentas)::int AS penta_games
    FROM match_participants mp
    LEFT JOIN LATERAL (
      SELECT (e -> 'stats' ->> 'neutralMinionsKilled')::float AS neutral,
             (e -> 'stats' -> 'own' ->> 'goldEarned')::float AS gold,
             (e -> 'stats' -> 'own' ->> 'pentaKills')::int AS pentas
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(mp.participants_json) = 'array' THEN mp.participants_json ELSE '[]'::jsonb END) e
      WHERE e ->> 'championName' = mp.champion_name AND (e ->> 'teamId')::int = mp.team_id
      LIMIT 1
    ) own ON true
    WHERE mp.participant_id = ${participantId}
      AND mp.game_start_timestamp >= ${cfg.start.getTime()}
      AND mp.game_start_timestamp < ${cfg.end.getTime()}
      AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
    GROUP BY mp.champion_name
  `) as ChampionAveragesRow[]
}

export function buildChampionStats(participantId: string, averages: readonly ChampionAveragesRow[], totals: readonly ChampionTotalsRow[]): ChampionStats[] {
  return averages.map((a) => {
    const rivals = totals
      .filter((t) => t.champion_name === a.champion_name)
      .sort((x, y) => compareSpecialist(x, y) || x.alias.localeCompare(y.alias, "es"))
    // Empate total = mismo puesto.
    const positionOf = (r: ChampionTotalsRow) => 1 + rivals.findIndex((t) => compareSpecialist(t, r) === 0)
    const mine = rivals.find((t) => t.participant_id === participantId)
    return {
      championName: a.champion_name,
      csPerMinute: a.avg_cs_per_min,
      goldPerMinute: a.avg_gold_per_min,
      pentaKills: a.penta_games > 0 ? a.penta_kills : null,
      pentaKillsPartial: a.penta_games < a.games,
      position: mine ? positionOf(mine) : null,
      players: rivals.length,
      standings: rivals.map((r) => ({
        position: positionOf(r), alias: r.alias, gameName: r.game_name, tagLine: r.tag_line,
        games: r.games, wins: r.wins, kda: calcKda(r),
      })),
    }
  })
}
