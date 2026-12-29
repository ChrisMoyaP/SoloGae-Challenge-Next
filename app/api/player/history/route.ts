import { NextRequest, NextResponse } from "next/server"
import sql from "@/lib/db"
import { withServerCache } from "@/lib/serverCache"
import { EVENT_TIME_ZONE, eventCacheKey, getEventConfig, getEventSnapshotDateRange } from "@/constants/events"
import type { PlayerHistoryResponse, PlayerHistorySnapshot } from "@/types/PlayerHistory"
import { isExcusedLoss, isOwnRemake } from "@/lib/matchRules"
import type { MatchEndContext } from "@/types/Ingest"
import { evaluateSync, loadParticipantSync } from "@/lib/syncStatus"

/**
 * Historial de rendimiento de un participante (RF-58, RF-59).
 *
 * Fuente: `match_participants` (fecha real de cada partida) y `rank_snapshots` (LP reales
 * capturados por el snapshot diario). Las series por hora/día se arman en el cliente con
 * src/lib/history/performanceSeries.ts para cambiar de granularidad sin volver a pedir datos.
 *
 * `lastSyncMs` (RF-75): última sincronización exitosa de este participante según
 * `participant_sync_status`. Sin esa tabla (migración pendiente) se usa la estimación global
 * anterior: máximo entre la última inserción de partidas y el fin de la última partida.
 */

const NAME_RE = /^[\p{L}\p{N} ._'-]{1,32}$/u
const TAG_RE = /^[\p{L}\p{N}]{2,8}$/u

interface MatchRow {
  match_id: string
  game_start_timestamp: number | string
  win: boolean
  kills: number
  deaths: number
  assists: number
  champion_name: string
  game_duration: number | string | null
  team_position: string | null
  team_id: number
  end_context: MatchEndContext | null
}

interface SnapshotRow {
  snapshot_date: string
  tier: string
  rank: string
  lp: number
  rank_value: number
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const gameName = (searchParams.get("gameName") ?? "").trim()
  const tagLine = (searchParams.get("tagLine") ?? "").trim()
  if (!NAME_RE.test(gameName) || !TAG_RE.test(tagLine)) {
    return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 })
  }

  const cfg = getEventConfig()
  const startMs = cfg.start.getTime()
  const endMs = cfg.end.getTime()
  const { from, to } = getEventSnapshotDateRange(cfg)

  try {
    const result = await withServerCache(
      eventCacheKey(`api:player-history:${gameName.toLowerCase()}#${tagLine.toLowerCase()}`, cfg),
      120,
      async (): Promise<PlayerHistoryResponse | null> => {
        const participant = (await sql`
          SELECT id FROM participants
          WHERE LOWER(game_name) = LOWER(${gameName}) AND LOWER(tag_line) = LOWER(${tagLine})
          LIMIT 1
        `) as { id: string }[]
        if (participant.length === 0) return null
        const pid = participant[0].id

        const [matches, snapshots, sync, individual] = await Promise.all([
          sql`
            SELECT match_id, game_start_timestamp, win, kills, deaths, assists, champion_name, game_duration, team_position, team_id, end_context
            FROM match_participants
            WHERE participant_id = ${pid}
              AND game_start_timestamp >= ${startMs}
              AND game_start_timestamp < ${endMs}
            ORDER BY game_start_timestamp ASC
          ` as unknown as Promise<MatchRow[]>,
          sql`
            SELECT snapshot_date::text, tier, rank, lp, rank_value
            FROM rank_snapshots
            WHERE participant_id = ${pid}
              AND snapshot_date >= ${from}::date
              AND snapshot_date <= ${to}::date
            ORDER BY snapshot_date ASC
          ` as unknown as Promise<SnapshotRow[]>,
          sql`
            SELECT
              (EXTRACT(EPOCH FROM MAX(created_at)) * 1000)::bigint AS inserted_ms,
              MAX(game_start_timestamp + game_duration::bigint * 1000) AS last_end_ms
            FROM match_participants
          ` as unknown as Promise<{ inserted_ms: number | string | null; last_end_ms: number | string | null }[]>,
          loadParticipantSync(pid),
        ])

        const syncCandidates = [sync[0]?.inserted_ms, sync[0]?.last_end_ms]
          .map((v) => (v === null || v === undefined ? NaN : Number(v)))
          .filter((v) => Number.isFinite(v))

        const globalEstimate = syncCandidates.length > 0 ? Math.max(...syncCandidates) : null
        const lastMatch = matches.reduce<number | null>((acc, m) => Math.max(acc ?? 0, Number(m.game_start_timestamp)), null)
        const syncInfo = evaluateSync(
          individual
            ? { ...individual, lastMatchMs: lastMatch, lastSnapshotDate: snapshots.at(-1)?.snapshot_date ?? null, source: "registro" }
            : {
                lastAttemptMs: null,
                lastSuccessMs: globalEstimate,
                lastError: null,
                lastMatchMs: lastMatch,
                lastSnapshotDate: snapshots.at(-1)?.snapshot_date ?? null,
                source: globalEstimate === null ? "none" : "global",
              },
          Date.now(),
        )

        return {
          timeZone: EVENT_TIME_ZONE,
          event: { start: cfg.startIso, end: cfg.endIso },
          lastSyncMs: syncInfo.lastSuccessMs,
          sync: syncInfo,
          matches: matches.map((m) => ({
            excusedLoss: isExcusedLoss(m.win, m.game_duration == null ? null : Number(m.game_duration), m.end_context),
            ownRemake: isOwnRemake(m.game_duration == null ? null : Number(m.game_duration), m.end_context),
            matchId: m.match_id,
            ts: Number(m.game_start_timestamp),
            win: m.win,
            kills: m.kills,
            deaths: m.deaths,
            assists: m.assists,
            championName: m.champion_name,
            teamPosition: m.team_position,
            teamId: m.team_id,
            duration: m.game_duration == null ? null : Number(m.game_duration),
          })),
          snapshots: snapshots.map((s): PlayerHistorySnapshot => ({
            date: s.snapshot_date,
            tier: s.tier,
            rank: s.rank,
            lp: s.lp,
            rankValue: s.rank_value,
          })),
        }
      },
    )

    if (!result) return NextResponse.json({ error: "Jugador no registrado" }, { status: 404 })
    return NextResponse.json(result, {
      headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=240" },
    })
  } catch (err) {
    console.error("[player-history] Error obteniendo historial", err)
    return NextResponse.json({ error: "No se pudo obtener el historial" }, { status: 500 })
  }
}
