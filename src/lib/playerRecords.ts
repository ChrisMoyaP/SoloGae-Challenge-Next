import sql from "@/lib/db"
import type { EventConfig } from "@/constants/events"
import { RECORD_IDS, type PlayerRecord, type RecordId } from "@/types/PlayerRecords"

export interface RecordRow {
  participant_id: string
  record: RecordId
  value: number
  champion_name: string
  game_start_timestamp: number | string
}

/** Mejor marca de cada participante por récord (sin remakes). Un dato no guardado se omite, no cuenta como 0. */
export async function loadTournamentRecords(cfg: EventConfig): Promise<RecordRow[]> {
  // Daño: el exacto o, en partidas antiguas, el recuperado del daño por minuto (como en matchHistory).
  return (await sql`
    SELECT DISTINCT ON (mp.participant_id, r.record)
           mp.participant_id, r.record, r.value, mp.champion_name, mp.game_start_timestamp
    FROM match_participants mp
    JOIN participants p ON p.id = mp.participant_id
    LEFT JOIN LATERAL (
      SELECT (e -> 'stats' ->> 'neutralMinionsKilled')::float AS neutral,
             (e -> 'stats' ->> 'totalDamageDealtToChampions')::float AS damage
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(mp.participants_json) = 'array' THEN mp.participants_json ELSE '[]'::jsonb END) e
      WHERE e ->> 'championName' = mp.champion_name AND (e ->> 'teamId')::int = mp.team_id
      LIMIT 1
    ) own ON true
    CROSS JOIN LATERAL (VALUES
      ('kills', mp.kills::float),
      ('assists', mp.assists::float),
      ('damage', COALESCE(own.damage, ROUND(mp.damage_per_minute * mp.game_duration / 60))),
      ('cs_per_min', (mp.total_minions_killed + own.neutral) / NULLIF(mp.game_duration, 0) * 60),
      ('duration', mp.game_duration::float)
    ) AS r(record, value)
    WHERE p.active = true
      AND mp.game_start_timestamp >= ${cfg.start.getTime()}
      AND mp.game_start_timestamp < ${cfg.end.getTime()}
      AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
      AND r.value IS NOT NULL
    ORDER BY mp.participant_id, r.record, r.value DESC, mp.game_start_timestamp ASC
  `) as RecordRow[]
}

export function buildPlayerRecords(participantId: string, rows: readonly RecordRow[]): PlayerRecord[] {
  return RECORD_IDS.flatMap((id) => {
    const all = rows.filter((r) => r.record === id)
    const mine = all.find((r) => r.participant_id === participantId)
    if (!mine) return []
    return [{
      id, value: mine.value, championName: mine.champion_name, ts: Number(mine.game_start_timestamp),
      position: 1 + all.filter((r) => r.value > mine.value).length, players: all.length,
    }]
  })
}
