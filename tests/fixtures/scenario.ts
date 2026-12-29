import { parseEventConfig } from "@/constants/events"
import type { TournamentMatch } from "@/lib/matchRules"
import type { ChallengeMatchRow } from "@/lib/challenges"

/**
 * Escenario FICTICIO compartido por pruebas unitarias, mocks E2E y semillas de la base de
 * pruebas (RF-64). Ninguna cuenta, alias o PUUID corresponde a una persona real.
 *
 * Periodo ficticio de pruebas: 23-nov-2026 00:00 → 1-dic-2026 00:00 (America/Santiago, UTC−3).
 * No es el periodo real de SoloGae 2 (15-ene → 15-feb-2027).
 */
export const TEST_EVENT = parseEventConfig({
  name: "SoloGae Pruebas",
  start: "2026-11-23T00:00:00-03:00",
  end: "2026-12-01T00:00:00-03:00",
})

/** "2026-11-24T23:55" (hora de Chile, UTC−3 en noviembre) → ms UTC. */
export function chileTs(local: string): number {
  return Date.parse(`${local}:00-03:00`)
}

let seq = 0
export function resetMatchSeq() {
  seq = 0
}

export interface MatchInput {
  at: string
  win: boolean
  k?: number
  d?: number
  a?: number
  champ?: string
  duration?: number | null
  id?: string
}

export function match(m: MatchInput): TournamentMatch {
  seq++
  return {
    matchId: m.id ?? `TST1_${String(seq).padStart(6, "0")}`,
    ts: chileTs(m.at),
    win: m.win,
    kills: m.k ?? 5,
    deaths: m.d ?? 5,
    assists: m.a ?? 5,
    championName: m.champ ?? "Ahri",
    duration: m.duration === undefined ? 1800 : m.duration,
  }
}

/** Secuencia W/L/R ("WWLRW") a partir de una hora, cada `everyMin` minutos. */
export function sequence(pattern: string, startLocal: string, opts: { everyMin?: number; champ?: string; k?: number; d?: number; a?: number } = {}): TournamentMatch[] {
  const every = (opts.everyMin ?? 40) * 60_000
  const t0 = chileTs(startLocal)
  return [...pattern].map((ch, i) => {
    seq++
    return {
      matchId: `TST1_${String(seq).padStart(6, "0")}`,
      ts: t0 + i * every,
      win: ch === "W",
      kills: opts.k ?? 5,
      deaths: opts.d ?? 5,
      assists: opts.a ?? 5,
      championName: opts.champ ?? "Ahri",
      duration: ch === "R" ? 200 : 1800,
    }
  })
}

/** `n` partidas repartidas en los días del periodo de prueba (para superar 100 partidas). */
export function manyGames(n: number, opts: { winEvery?: number; champ?: string; k?: number; d?: number; a?: number; fromDay?: number } = {}): TournamentMatch[] {
  const out: TournamentMatch[] = []
  const days = 8 - (opts.fromDay ?? 0)
  for (let i = 0; i < n; i++) {
    seq++
    const day = (opts.fromDay ?? 0) + (i % days)
    const slot = Math.floor(i / days)
    out.push({
      matchId: `TST1_${String(seq).padStart(6, "0")}`,
      ts: TEST_EVENT.start.getTime() + day * 86_400_000 + 8 * 3_600_000 + slot * 25 * 60_000,
      win: opts.winEvery ? i % opts.winEvery === 0 : i % 2 === 0,
      kills: opts.k ?? 5,
      deaths: opts.d ?? 5,
      assists: opts.a ?? 5,
      championName: opts.champ ?? "Ahri",
      duration: 1800,
    })
  }
  return out
}

/** Convierte partidas a filas del SELECT de /api/challenges. */
export function toChallengeRows(
  player: { alias: string; gameName: string; tagLine?: string; region?: string; status?: string; prizeEligible?: boolean; twitch?: string | null },
  matches: TournamentMatch[],
): ChallengeMatchRow[] {
  const base = {
    alias: player.alias,
    game_name: player.gameName,
    tag_line: player.tagLine ?? "TST",
    region: player.region ?? "LA2",
    twitch_username: player.twitch ?? null,
    competition_status: player.status ?? "active",
    prize_eligible: String(player.prizeEligible ?? true),
  }
  if (matches.length === 0) {
    return [{ ...base, match_id: null, game_start_timestamp: null, game_duration: null, champion_name: null, win: null, kills: null, deaths: null, assists: null }]
  }
  return matches.map((m) => ({
    ...base,
    match_id: m.matchId,
    game_start_timestamp: m.ts,
    game_duration: m.duration,
    champion_name: m.championName,
    win: m.win,
    kills: m.kills,
    deaths: m.deaths,
    assists: m.assists,
  }))
}

/** RF-116 — `n` partidas con un mismo campeón, exactamente `wins` victorias (las primeras). */
export function champGames(n: number, wins: number, champ: string, opts: { k?: number; d?: number; a?: number; fromDay?: number } = {}): TournamentMatch[] {
  return manyGames(n, { champ, ...opts }).map((m, i) => ({ ...m, win: i < wins }))
}
