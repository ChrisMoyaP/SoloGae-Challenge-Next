import sql from "@/lib/db"
import { withServerCache } from "@/lib/serverCache"
import type { SpectatorGame } from "@/lib/spectator"

/**
 * Ciclo 9 — Lectura pública del estado competitivo SIN consultar Riot.
 *
 * Rango/LP y "en partida" los escriben solo los trabajos programados (ingesta y snapshot) en
 * `participant_live_status` (scripts/sql/2027-02-c9-participant-live.sql). Las páginas leen esta
 * tabla (una consulta, caché de 20 s por instancia): las recargas de los visitantes nunca generan
 * solicitudes a Riot. Sin la tabla (migración pendiente) o sin fila, se usa el último rango diario
 * de `rank_snapshots` y nadie figura "en partida".
 */
export const LIVE_STATUS_TTL_SECONDS = 20
/** Un "en partida" no se muestra si el trabajo dejó de confirmarlo hace más de 10 min. */
export const LIVE_STALE_MS = 10 * 60_000

export interface StoredSoloQ {
  tier: string
  rank: string
  lp: number
  wins: number
  losses: number
}

export interface StoredLiveEntry {
  participantId: string
  puuid: string | null
  soloQ: StoredSoloQ | null
  rankCheckedAt: string | null
  game: SpectatorGame | null
}

interface LiveRow {
  id: string
  game_name: string
  tag_line: string
  puuid: string | null
  tier: string | null
  rank: string | null
  lp: number | string | null
  wins: number | string | null
  losses: number | string | null
  rank_checked_at: string | null
  in_game: boolean | null
  game: SpectatorGame | string | null
  live_checked_at: string | null
  snap_tier: string | null
  snap_rank: string | null
  snap_lp: number | string | null
}

export interface StoredLiveIndex {
  byRiotId: Map<string, StoredLiveEntry>
  byPuuid: Map<string, StoredLiveEntry>
}

const riotKey = (gameName: string, tagLine: string) => `${gameName}#${tagLine}`.toLowerCase()
const num = (v: number | string | null | undefined) => (v == null ? null : Number(v))

export function toLiveEntry(r: LiveRow, nowMs: number): StoredLiveEntry {
  const fresh = r.live_checked_at != null && nowMs - Date.parse(r.live_checked_at) <= LIVE_STALE_MS
  const game = r.in_game && fresh && r.game ? (typeof r.game === "string" ? (JSON.parse(r.game) as SpectatorGame) : r.game) : null
  let soloQ: StoredSoloQ | null = null
  if (r.tier && r.rank && r.lp != null) {
    soloQ = { tier: r.tier, rank: r.rank, lp: num(r.lp)!, wins: num(r.wins) ?? 0, losses: num(r.losses) ?? 0 }
  } else if (r.rank_checked_at == null && r.snap_tier && r.snap_rank && r.snap_lp != null) {
    // Sin dato del trabajo: último rango diario (sin victorias/derrotas de temporada).
    soloQ = { tier: r.snap_tier, rank: r.snap_rank, lp: num(r.snap_lp)!, wins: 0, losses: 0 }
  }
  return { participantId: r.id, puuid: r.puuid, soloQ, rankCheckedAt: r.rank_checked_at, game }
}

async function queryLiveRows(): Promise<LiveRow[]> {
  try {
    return (await sql`
      SELECT p.id, p.game_name, p.tag_line, p.puuid,
             ls.tier, ls.rank, ls.lp, ls.wins, ls.losses, ls.rank_checked_at, ls.in_game, ls.game, ls.live_checked_at,
             rs.tier AS snap_tier, rs.rank AS snap_rank, rs.lp AS snap_lp
      FROM participants p
      LEFT JOIN participant_live_status ls ON ls.participant_id = p.id
      LEFT JOIN LATERAL (
        SELECT tier, rank, lp FROM rank_snapshots WHERE participant_id = p.id ORDER BY snapshot_date DESC LIMIT 1
      ) rs ON true
      WHERE p.active = true
    `) as LiveRow[]
  } catch (err) {
    if ((err as { code?: string })?.code !== "42P01") throw err
    // Migración del ciclo 9 pendiente: solo el último rango diario.
    return (await sql`
      SELECT p.id, p.game_name, p.tag_line, p.puuid,
             NULL AS tier, NULL AS rank, NULL AS lp, NULL AS wins, NULL AS losses, NULL AS rank_checked_at, false AS in_game, NULL AS game, NULL AS live_checked_at,
             rs.tier AS snap_tier, rs.rank AS snap_rank, rs.lp AS snap_lp
      FROM participants p
      LEFT JOIN LATERAL (
        SELECT tier, rank, lp FROM rank_snapshots WHERE participant_id = p.id ORDER BY snapshot_date DESC LIMIT 1
      ) rs ON true
      WHERE p.active = true
    `) as LiveRow[]
  }
}

/** Índice del estado guardado (una consulta compartida por todas las rutas públicas). */
export async function loadStoredLive(nowMs: number = Date.now()): Promise<StoredLiveIndex> {
  const rows = await withServerCache("db:participant-live-status", LIVE_STATUS_TTL_SECONDS, queryLiveRows)
  const byRiotId = new Map<string, StoredLiveEntry>()
  const byPuuid = new Map<string, StoredLiveEntry>()
  for (const r of rows) {
    const e = toLiveEntry(r, nowMs)
    byRiotId.set(riotKey(r.game_name, r.tag_line), e)
    if (r.puuid) byPuuid.set(r.puuid, e)
  }
  return { byRiotId, byPuuid }
}

/** Mismo formato que fetchRiotPlayerSoloQ, desde Neon (sin Riot), más la hora real de la lectura del rango. */
export async function getStoredSoloQ(gameName: string, tagLine: string, knownPuuid?: string | null) {
  const entry = (await loadStoredLive()).byRiotId.get(riotKey(gameName, tagLine))
  return { puuid: entry?.puuid ?? knownPuuid ?? "", riotId: `${gameName}#${tagLine}`, soloQ: entry?.soloQ ?? null, rankCheckedAt: entry?.rankCheckedAt ?? null }
}

/** Partida en curso guardada por el último trabajo (null si no hay o ya no es reciente). */
export async function getStoredActiveGame(puuid: string | null | undefined): Promise<SpectatorGame | null> {
  if (!puuid) return null
  return (await loadStoredLive()).byPuuid.get(puuid)?.game ?? null
}
