import sql from "@/lib/db"
import { matchHostForMatchId } from "@/constants/regions"
import { mergeStoredStats, type StoredMatchIdentity } from "./matchDetail"
import { DeadlineReachedError, type RiotClient } from "./riotClient"

/**
 * Recuperación de las estadísticas de los diez jugadores y de cómo terminó la partida (`end_context`) en filas
 * guardadas antes de que la ingesta los incluyera. Solo la usa scripts/review-backfill.mjs (rama revision-real), nunca la automatización.
 *
 * - Pendiente = fila sin `stats` en los diez jugadores o sin `end_context`: el avance está en la propia base, así que se reanuda sola.
 * - Una consulta por match_id, aunque la compartan varios participantes; sus filas se actualizan en una transacción.
 * - Solo se escriben `participants_json` y `end_context`: no inserta ni elimina filas, ni toca LP, snapshots u otras columnas.
 */
export type PendingMatchRow = StoredMatchIdentity & { participant_id: string }

export async function loadPendingRows(): Promise<PendingMatchRow[]> {
  return (await sql`
    SELECT match_id, participant_id, champion_name, team_id, game_start_timestamp, participants_json
    FROM match_participants
    WHERE end_context IS NULL OR CASE WHEN jsonb_typeof(participants_json) = 'array'
      THEN (SELECT COUNT(*) FROM jsonb_array_elements(participants_json) e WHERE jsonb_typeof(e -> 'stats') = 'object') < 10
      ELSE true END
    ORDER BY game_start_timestamp DESC, match_id DESC
  `) as PendingMatchRow[]
}

export function groupByMatch(rows: PendingMatchRow[]): Map<string, PendingMatchRow[]> {
  const groups = new Map<string, PendingMatchRow[]>()
  for (const r of rows) groups.set(r.match_id, [...(groups.get(r.match_id) ?? []), r])
  return groups
}

export interface BackfillReport {
  pendingMatches: number
  requested: number
  recoveredMatches: number
  updatedRows: number
  /** Partidas que no se pudieron completar y su motivo (siguen pendientes). */
  failed: { matchId: string; reason: string }[]
  /** true: se agotó el tiempo o el cupo; volver a ejecutar para continuar. */
  incomplete: boolean
}

export async function runStatsBackfill({ riot, maxMatches }: { riot: RiotClient; maxMatches: number }): Promise<BackfillReport> {
  const groups = groupByMatch(await loadPendingRows())
  const report: BackfillReport = { pendingMatches: groups.size, requested: 0, recoveredMatches: 0, updatedRows: 0, failed: [], incomplete: groups.size > maxMatches }
  for (const [matchId, rows] of [...groups].slice(0, maxMatches)) {
    let raw: unknown
    try {
      const res = await riot.get(`${matchHostForMatchId(matchId)}/lol/match/v5/matches/${encodeURIComponent(matchId)}`)
      report.requested++
      if (!res.ok) {
        report.failed.push({ matchId, reason: `http_${res.status}` })
        continue
      }
      raw = await res.json().catch(() => null)
    } catch (err) {
      if (!(err instanceof DeadlineReachedError)) throw err // clave rechazada u otro error: detener
      report.incomplete = true
      break
    }
    const merged = rows.map((r) => ({ row: r, data: mergeStoredStats(raw, r) }))
    if (merged.some((x) => x.data === null)) {
      report.failed.push({ matchId, reason: "detalle_no_coincide" })
      continue
    }
    const results = await sql.transaction((tx) => merged.map(({ row, data }) => tx`
      UPDATE match_participants SET participants_json = ${JSON.stringify(data!.members)}::jsonb, end_context = ${JSON.stringify(data!.endContext)}::jsonb
      WHERE match_id = ${matchId} AND participant_id = ${row.participant_id}
      RETURNING match_id
    `))
    report.recoveredMatches++
    report.updatedRows += results.reduce((n, r) => n + (r as unknown[]).length, 0)
  }
  return report
}
