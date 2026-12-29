import type { EventConfig } from "@/constants/events"
import { calcKda, compareKdaTotals, countPerfectKdaMatches, perfectKdaRate, sumKdaTotals } from "@/utils/kda"
import { constantSummary, dailyGameCounts, CONSTANT_MIN_GAMES_PER_DAY } from "./activity"
import { isPrizeEligible, parseBool, parseCompetitionStatus } from "./eligibility"
import type { MatchEndContext } from "@/types/Ingest"
import { isExcusedLoss, isOwnRemake, streakTimeline, validTournamentMatches, type TournamentMatch } from "./matchRules"
import type { SuspensionPeriod } from "./suspensions"
import { summarizeStreaks, type StreakBlock } from "./streaks"
import type {
  ChallengeStanding,
  ChallengesResponse,
  KdaPendingEntry,
  PlayerChallengeStats,
  PrizeDrawRecord,
  SpecialistChampion,
  StreakInfo,
} from "@/types/Challenges"

/**
 * Clasificaciones de las categorías de premios (RF-61, RF-66…RF-72). Funciones puras: la ruta
 * /api/challenges solo consulta la base y llama aquí; las pruebas usan los mismos cálculos.
 *
 * Partidas válidas: Ranked Solo/Duo dentro de [EVENT_START, EVENT_END), sin remakes ni
 * duplicados (ver `validTournamentMatches`).
 *
 * RF-123: las partidas iniciadas durante una suspensión no son válidas (filtro central en
 * `validTournamentMatches`). La suspensión no quita la elegibilidad general.
 *
 * Elegibilidad para premios (`isPrizeEligible`): no retirado, no descalificado y sin pérdida del
 * derecho a premios. Nunca se infiere una sanción a partir de estadísticas.
 *
 * Estas funciones producen CLASIFICACIONES ESTADÍSTICAS. Los ganadores (exclusiones entre
 * categorías, premios compartidos, resoluciones pendientes) los determina únicamente
 * `src/lib/prizeAllocation.ts` (RF-117/118).
 *
 * Empates que persisten tras todos los desempates oficiales: posición compartida (1, 1, 3…).
 */

/** RF-C6-04 — Mejor KDA: requiere AL MENOS 100 partidas válidas (100 ya compite). */
export const KDA_MIN_VALID_GAMES = 100

export interface ChallengeMatchRow {
  /** Identificador interno (solo servidor): asocia las suspensiones. Nunca se expone. */
  participant_id?: string
  alias: string
  game_name: string
  tag_line: string
  region: string | null
  twitch_username?: string | null
  competition_status?: string | null
  prize_eligible?: boolean | string | null
  match_id: string | null
  game_start_timestamp: number | string | null
  game_duration?: number | string | null
  champion_name?: string | null
  win: boolean | null
  kills: number | null
  deaths: number | null
  assists: number | null
  end_context?: MatchEndContext | null
}

/** Identificador del periodo para el registro de sorteos (no mezcla ediciones). */
export function drawEventKey(cfg: EventConfig): string {
  return `${cfg.startIso}|${cfg.endIso}`
}

export { isPrizeEligible, leaderboardAdminFlags, parseCompetitionStatus, prizeIneligibilityReason } from "./eligibility"

export function riotIdKey(gameName: string, tagLine: string): string {
  return `${gameName.toLowerCase()}#${tagLine.toLowerCase()}`
}

// ── Especialista (RF-66) ────────────────────────────────────────────────────────────

type SpecialistTotals = Pick<SpecialistChampion, "games" | "wins" | "kills" | "deaths" | "assists">

/** Victorias desc → win rate desc (exacto) → KDA acumulado desc (exacto). 0 = empate total. */
export function compareSpecialist(a: SpecialistTotals, b: SpecialistTotals): number {
  const byWins = b.wins - a.wins
  if (byWins !== 0) return byWins
  const byRate = b.wins * a.games - a.wins * b.games // wa/ga vs wb/gb sin división
  if (byRate !== 0) return byRate
  return compareKdaTotals(a, b)
}

export function championBreakdown(valid: readonly TournamentMatch[]): SpecialistChampion[] {
  const byChampion = new Map<string, TournamentMatch[]>()
  for (const m of valid) {
    if (!m.championName) continue
    const list = byChampion.get(m.championName) ?? []
    list.push(m)
    byChampion.set(m.championName, list)
  }
  return [...byChampion.entries()].map(([championName, ms]) => {
    const totals = sumKdaTotals(ms)
    const wins = ms.filter((m) => m.win).length
    return {
      championName,
      games: ms.length,
      wins,
      losses: ms.length - wins,
      winrate: (wins / ms.length) * 100,
      kda: calcKda(totals),
      ...totals,
      perfectGames: countPerfectKdaMatches(ms),
    }
  })
}

/**
 * RF-C6-03 — Mejor campeón para Especialista: sin mínimo de partidas ni campeón declarado. Se
 * evalúan todos los campeones jugados y gana el de más victorias (no necesariamente el más
 * jugado), con los MISMOS criterios que la clasificación. Empate total entre campeones de un
 * mismo jugador → nombre (no afecta a la competencia entre participantes: valores idénticos).
 */
export function bestSpecialistChampion(valid: readonly TournamentMatch[]): SpecialistChampion | null {
  const list = championBreakdown(valid).sort((a, b) => compareSpecialist(a, b) || a.championName.localeCompare(b.championName))
  return list[0] ?? null
}

// ── Agregación por participante ─────────────────────────────────────────────────────

function streakInfo(b: StreakBlock | null): StreakInfo | null {
  return b ? { length: b.length, ...b.totals, startTs: b.startTs, endTs: b.endTs, kda: b.kda, perfectGames: b.perfectGames, active: b.active } : null
}

interface PlayerAccumulator {
  stats: Omit<PlayerChallengeStats, "games" | "wins" | "losses" | "kills" | "deaths" | "assists" | "kda" | "perfectGames" | "perfectRate" | "bestStreak" | "secondStreak" | "currentStreak" | "best" | "second" | "specialist" | "constantDays">
  participantId: string | null
  matches: TournamentMatch[]
}

export interface AggregateOptions {
  cfg: EventConfig
  nowMs: number
  /** RF-123 — Suspensiones por id interno de participante (las filas traen `participant_id`). */
  suspensions?: ReadonlyMap<string, readonly SuspensionPeriod[]>
}

/** Agrega partidas por participante (incluye participantes sin partidas: fila con match_id null). */
export function aggregatePlayerStats(rows: ChallengeMatchRow[], { cfg, suspensions }: AggregateOptions): PlayerChallengeStats[] {
  const players = new Map<string, PlayerAccumulator>()
  for (const r of rows) {
    const key = riotIdKey(r.game_name, r.tag_line)
    let p = players.get(key)
    if (!p) {
      p = {
        stats: {
          key,
          alias: r.alias,
          gameName: r.game_name,
          tagLine: r.tag_line,
          region: r.region,
          competitionStatus: parseCompetitionStatus(r.competition_status),
          prizeEligible: parseBool(r.prize_eligible, true),
          retiredMarker: r.twitch_username === "RETIRADO",
        },
        participantId: r.participant_id ?? null,
        matches: [],
      }
      players.set(key, p)
    }
    if (!r.match_id || r.game_start_timestamp === null || r.win === null) continue
    const duration = r.game_duration === null || r.game_duration === undefined ? null : Number(r.game_duration)
    p.matches.push({
      matchId: r.match_id,
      ts: Number(r.game_start_timestamp),
      win: r.win,
      kills: r.kills ?? 0,
      deaths: r.deaths ?? 0,
      assists: r.assists ?? 0,
      championName: r.champion_name ?? "",
      duration,
      excusedLoss: isExcusedLoss(r.win, duration, r.end_context),
      ownRemake: isOwnRemake(duration, r.end_context),
    })
  }

  const window = { fromMs: cfg.start.getTime(), toMs: cfg.end.getTime() }
  return [...players.values()].map(({ stats, participantId, matches }) => {
    const periods = participantId ? suspensions?.get(participantId) : undefined
    const valid = validTournamentMatches(matches, window, periods)
    const totals = sumKdaTotals(valid)
    const wins = valid.filter((m) => m.win).length
    const perfectGames = countPerfectKdaMatches(valid)
    const streaks = summarizeStreaks(streakTimeline(matches, window, periods))
    return {
      ...stats,
      games: valid.length,
      wins,
      losses: valid.length - wins,
      ...totals,
      kda: valid.length > 0 ? calcKda(totals) : 0,
      perfectGames,
      perfectRate: perfectKdaRate(perfectGames, valid.length),
      bestStreak: streaks.best?.length ?? 0,
      secondStreak: streaks.second?.length ?? 0,
      currentStreak: streaks.current,
      best: streakInfo(streaks.best),
      second: streakInfo(streaks.second),
      specialist: bestSpecialistChampion(valid),
      constantDays: [...dailyGameCounts(valid).values()].filter((n) => n >= CONSTANT_MIN_GAMES_PER_DAY).length,
    }
  })
}

// ── Clasificación genérica con desempates ───────────────────────────────────────────

/**
 * Ordena con `compare` (todos los desempates) y asigna posiciones: comparte posición solo si
 * `compare` devuelve 0. El orden visual entre empatados es alfabético (no decide nada).
 */
export function rankPlayers(
  players: PlayerChallengeStats[],
  compare: (a: PlayerChallengeStats, b: PlayerChallengeStats) => number,
  value: (p: PlayerChallengeStats) => number,
): ChallengeStanding[] {
  const sorted = [...players].sort((a, b) => compare(a, b) || a.alias.localeCompare(b.alias, "es") || a.key.localeCompare(b.key))
  const leader = sorted[0] ? value(sorted[0]) : 0
  let position = 0
  return sorted.map((p, i) => {
    if (i === 0 || compare(sorted[i - 1], p) !== 0) position = i + 1
    const tied = (i > 0 && compare(sorted[i - 1], p) === 0) || (i < sorted.length - 1 && compare(p, sorted[i + 1]) === 0)
    return {
      key: p.key,
      alias: p.alias,
      gameName: p.gameName,
      tagLine: p.tagLine,
      region: p.region,
      games: p.games,
      value: value(p),
      position,
      gapToLeader: leader - value(p),
      tied,
    }
  })
}

/** RF-66/RF-C6-03 — Especialista: participantes elegibles con al menos una victoria válida. */
export function rankSpecialist(players: PlayerChallengeStats[]): ChallengeStanding[] {
  const list = players.filter((p) => isPrizeEligible(p) && p.specialist && p.specialist.wins > 0)
  return rankPlayers(list, (a, b) => compareSpecialist(a.specialist!, b.specialist!), (p) => p.specialist!.wins)
}

/** RF-67 — Mejor KDA: KDA acumulado (exacto) → más partidas perfectas → empate compartido. */
export function compareBestKda(a: PlayerChallengeStats, b: PlayerChallengeStats): number {
  return compareKdaTotals(a, b) || b.perfectGames - a.perfectGames
}

export function rankKda(players: PlayerChallengeStats[]): { standings: ChallengeStanding[]; pending: KdaPendingEntry[] } {
  const withGames = players.filter((p) => isPrizeEligible(p) && p.games > 0)
  const eligible = withGames.filter((p) => p.games >= KDA_MIN_VALID_GAMES)
  const pending = withGames
    .filter((p) => p.games < KDA_MIN_VALID_GAMES)
    .sort((a, b) => compareBestKda(a, b) || a.alias.localeCompare(b.alias, "es"))
    .map((p) => ({ key: p.key, alias: p.alias, games: p.games, kda: p.kda, perfectGames: p.perfectGames, remaining: KDA_MIN_VALID_GAMES - p.games }))
  return { standings: rankPlayers(eligible, compareBestKda, (p) => p.kda), pending }
}

/** RF-69 — Mejor racha → segunda mejor racha → KDA acumulado de la mejor racha. */
export function compareBestStreak(a: PlayerChallengeStats, b: PlayerChallengeStats): number {
  const byBest = b.bestStreak - a.bestStreak
  if (byBest !== 0) return byBest
  const bySecond = b.secondStreak - a.secondStreak
  if (bySecond !== 0) return bySecond
  if (!a.best || !b.best) return 0
  return compareKdaTotals(a.best, b.best)
}

export function rankStreak(players: PlayerChallengeStats[]): ChallengeStanding[] {
  return rankPlayers(players.filter((p) => isPrizeEligible(p) && p.games > 0), compareBestStreak, (p) => p.bestStreak)
}

/** RF-72 — El Constante: días con ≥ 3 partidas. Empate en el primer lugar → sorteo administrativo. */
export function rankConstant(players: PlayerChallengeStats[]): ChallengeStanding[] {
  return rankPlayers(players.filter((p) => isPrizeEligible(p) && p.games > 0), (a, b) => b.constantDays - a.constantDays, (p) => p.constantDays)
}

/** Candidatos empatados en el primer lugar de El Constante (vacío si hay un líder único). */
export function constantTiedLeaders(standings: ChallengeStanding[]): ChallengeStanding[] {
  const leaders = standings.filter((s) => s.position === 1 && s.value > 0)
  return leaders.length > 1 ? leaders : []
}

// ── Respuesta completa ──────────────────────────────────────────────────────────────

export function buildChallenges(
  rows: ChallengeMatchRow[],
  opts: AggregateOptions & { records?: readonly PrizeDrawRecord[] },
): Omit<ChallengesResponse, "generatedAt"> {
  const players = aggregatePlayerStats(rows, opts)
  const kda = rankKda(players)
  const constant = rankConstant(players)
  const summary = constantSummary([], opts.cfg, opts.nowMs)
  // RF-122: el sorteo se valida contra los candidatos DEFINITIVOS (tras las exclusiones) en
  // src/lib/prizeAllocation.ts; aquí solo se entregan los registros.
  const record = (category: string) => opts.records?.find((r) => r.category === category) ?? null
  return {
    kdaMinGames: KDA_MIN_VALID_GAMES,
    players,
    specialist: rankSpecialist(players),
    streak: rankStreak(players),
    kda: kda.standings,
    kdaPending: kda.pending,
    constant,
    constantDraw: record("constant"),
    resolutions: { champion: record("champion"), runnerUp: record("runner_up") },
    constantDays: { elapsed: summary.elapsedDays, remaining: summary.remainingDays, total: summary.totalDays },
  }
}
