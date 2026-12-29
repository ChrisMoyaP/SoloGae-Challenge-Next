import sql from "@/lib/db"
import { platformHost, type PlatformId } from "@/constants/regions"
import type { SpectatorGame } from "@/lib/spectator"
import type { RiotClient } from "./riotClient"

/**
 * Ciclo 9 — Detección de partidas nuevas sin listar el historial de todos en cada ejecución.
 *
 * Cada ejecución (cada 2 min en la ventana rápida) consulta spectator-v5 por participante (1 solicitud):
 * - si estaba en partida y ya no (o cambió de partida), su partida terminó → se lista y se descarga de
 *   inmediato y, durante RECHECK_MS, se vuelve a listar hasta que Riot la publique;
 * - si sigue en la misma partida, no se lista (no puede haber terminado otra);
 * - barrido de seguridad: cada participante se lista al menos cada SWEEP_MS.
 * Tras guardar partidas nuevas se actualiza su rango/LP (league-v4). El estado queda en
 * `participant_live_status`, que el sitio lee sin consultar Riot.
 */
export const RECHECK_MS = 10 * 60_000
export const SWEEP_MS = 15 * 60_000
/** Rango sin actualizar por partidas: se refresca a lo sumo cada 6 h (decaimiento, ajustes de LP). */
export const RANK_STALE_MS = 6 * 60 * 60_000
export const MAX_STALE_RANK_REFRESH_PER_RUN = 5

export interface LiveRow {
  participant_id: string
  in_game: boolean
  game_id: string | null
  rank_checked_at: string | null
  live_checked_at: string | null
  recheck_until: string | null
  listed_at: string | null
}

export interface SpectatorResult {
  /** null = no se pudo saber (error de Riot): se trata como "listar por las dudas". */
  inGame: boolean | null
  game: SpectatorGame | null
}

export interface SoloQRank {
  tier: string
  rank: string
  lp: number
  wins: number
  losses: number
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN)

/** Estado previo por participante; null si la tabla del ciclo 9 no existe (modo anterior). */
export async function loadLiveRows(): Promise<Map<string, LiveRow> | null> {
  try {
    const rows = (await sql`
      SELECT participant_id, in_game, game_id, rank_checked_at, live_checked_at, recheck_until, listed_at
      FROM participant_live_status
    `) as LiveRow[]
    return new Map(rows.map((r) => [r.participant_id, r]))
  } catch (err) {
    if ((err as { code?: string })?.code === "42P01") return null
    throw err
  }
}

export async function checkSpectator(riot: RiotClient, puuid: string, platform: PlatformId): Promise<SpectatorResult> {
  const res = await riot.get(`${platformHost(platform)}/lol/spectator/v5/active-games/by-summoner/${encodeURIComponent(puuid)}`)
  if (res.status === 404) return { inGame: false, game: null }
  if (!res.ok) return { inGame: null, game: null }
  const game = (await res.json().catch(() => null)) as SpectatorGame | null
  return game && typeof game.gameId === "number" ? { inGame: true, game } : { inGame: null, game: null }
}

/**
 * Decide si hay que listar las partidas del participante en esta ejecución.
 * Devuelve también el nuevo `recheck_until` (ventana de relistado tras terminar una partida).
 */
export function listingDecision(prev: LiveRow | undefined, spec: SpectatorResult, nowMs: number): { due: boolean; recheckUntil: number | null; reason: string } {
  const gameId = spec.game ? String(spec.game.gameId) : null
  const finished = Boolean(prev?.in_game) && (spec.inGame === false || (spec.inGame === true && prev?.game_id !== gameId))
  const prevRecheck = ms(prev?.recheck_until)
  const recheckUntil = finished ? nowMs + RECHECK_MS : Number.isFinite(prevRecheck) && prevRecheck > nowMs ? prevRecheck : null
  if (spec.inGame === null) return { due: true, recheckUntil, reason: "spectator_unknown" }
  if (finished) return { due: true, recheckUntil, reason: "game_finished" }
  if (recheckUntil) return { due: true, recheckUntil, reason: "recheck" }
  const listed = ms(prev?.listed_at)
  if (!Number.isFinite(listed) || nowMs - listed >= SWEEP_MS) return { due: true, recheckUntil, reason: "sweep" }
  return { due: false, recheckUntil, reason: spec.inGame ? "in_game" : "idle" }
}

export async function fetchSoloQRank(riot: RiotClient, puuid: string, platform: PlatformId): Promise<SoloQRank | null | "error"> {
  const res = await riot.get(`${platformHost(platform)}/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`)
  if (!res.ok) return "error"
  const entries = (await res.json().catch(() => null)) as { queueType?: string; tier: string; rank: string; leaguePoints: number; wins: number; losses: number }[] | null
  if (!Array.isArray(entries)) return "error"
  const solo = entries.find((e) => e.queueType === "RANKED_SOLO_5x5")
  return solo ? { tier: solo.tier, rank: solo.rank, lp: solo.leaguePoints, wins: solo.wins, losses: solo.losses } : null
}

/**
 * Rangos guardados por la ingesta (actualizados tras cada partida nueva). null si la tabla no existe.
 * El snapshot de 30 min los reutiliza mientras no tengan más de RANK_STALE_MS: el LP solo cambia al
 * jugar, y cada partida guardada ya refrescó el rango.
 */
export async function loadStoredRanks(): Promise<Map<string, { soloQ: SoloQRank | null; checkedAtMs: number }> | null> {
  try {
    const rows = (await sql`
      SELECT participant_id, tier, rank, lp, wins, losses, rank_checked_at
      FROM participant_live_status WHERE rank_checked_at IS NOT NULL
    `) as { participant_id: string; tier: string | null; rank: string | null; lp: number | null; wins: number | null; losses: number | null; rank_checked_at: string }[]
    return new Map(rows.map((r) => [r.participant_id, {
      soloQ: r.tier && r.rank && r.lp != null ? { tier: r.tier, rank: r.rank, lp: Number(r.lp), wins: Number(r.wins ?? 0), losses: Number(r.losses ?? 0) } : null,
      checkedAtMs: Date.parse(r.rank_checked_at),
    }]))
  } catch (err) {
    if ((err as { code?: string })?.code === "42P01") return null
    throw err
  }
}

export function rankIsStale(prev: LiveRow | undefined, nowMs: number): boolean {
  const checked = ms(prev?.rank_checked_at)
  return !Number.isFinite(checked) || nowMs - checked >= RANK_STALE_MS
}

export async function saveSpectator(participantId: string, spec: SpectatorResult, recheckUntil: number | null, nowMs: number): Promise<void> {
  if (spec.inGame === null) return
  const game = spec.game ? JSON.stringify(spec.game) : null
  const gameId = spec.game ? String(spec.game.gameId) : null
  const at = new Date(nowMs).toISOString()
  const recheck = recheckUntil ? new Date(recheckUntil).toISOString() : null
  await sql`
    INSERT INTO participant_live_status (participant_id, in_game, game_id, game, live_checked_at, recheck_until, updated_at)
    VALUES (${participantId}, ${spec.inGame}, ${gameId}, ${game}::jsonb, ${at}, ${recheck}, now())
    ON CONFLICT (participant_id) DO UPDATE SET
      in_game = EXCLUDED.in_game, game_id = EXCLUDED.game_id, game = EXCLUDED.game,
      live_checked_at = EXCLUDED.live_checked_at, recheck_until = EXCLUDED.recheck_until, updated_at = now()
  `
}

export async function saveListed(participantId: string, nowMs: number, clearRecheck: boolean): Promise<void> {
  const at = new Date(nowMs).toISOString()
  await sql`
    INSERT INTO participant_live_status (participant_id, listed_at, updated_at)
    VALUES (${participantId}, ${at}, now())
    ON CONFLICT (participant_id) DO UPDATE SET
      listed_at = EXCLUDED.listed_at,
      recheck_until = CASE WHEN ${clearRecheck} THEN NULL ELSE participant_live_status.recheck_until END,
      updated_at = now()
  `
}

export async function saveRank(participantId: string, rank: SoloQRank | null, nowMs: number): Promise<void> {
  const at = new Date(nowMs).toISOString()
  await sql`
    INSERT INTO participant_live_status (participant_id, tier, rank, lp, wins, losses, rank_checked_at, updated_at)
    VALUES (${participantId}, ${rank?.tier ?? null}, ${rank?.rank ?? null}, ${rank?.lp ?? null}, ${rank?.wins ?? null}, ${rank?.losses ?? null}, ${at}, now())
    ON CONFLICT (participant_id) DO UPDATE SET
      tier = EXCLUDED.tier, rank = EXCLUDED.rank, lp = EXCLUDED.lp, wins = EXCLUDED.wins, losses = EXCLUDED.losses,
      rank_checked_at = EXCLUDED.rank_checked_at, updated_at = now()
  `
}
