import type { EventConfig } from "@/constants/events"
import { calcKda, compareKdaTotals, countPerfectKdaMatches, perfectKdaRate, sumKdaTotals } from "@/utils/kda"
import {
  constantSummary, dailyGameCounts, gamesInLastWeek, lastWeekWindow, CONSTANT_MIN_GAMES_PER_DAY, PERSEVERANCE_MIN_LAST_WEEK_GAMES,
} from "./activity"
import { isPrizeEligible, parseBool, parseCompetitionStatus } from "./eligibility"
import { validTournamentMatches, type TournamentMatch } from "./matchRules"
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
 * Elegibilidad para premios (`isPrizeEligible`): no retirado, no descalificado y sin pérdida del
 * derecho a premios. Una suspensión, por sí sola, no quita la elegibilidad (no está definido
 * en el reglamento). Nunca se infiere una sanción a partir de estadísticas.
 *
 * Empates que persisten tras todos los desempates oficiales: posición compartida (1, 1, 3…).
 */

/** Mejor KDA: requiere MÁS de 100 partidas válidas (101 o más). */
export const KDA_MIN_VALID_GAMES = 101
/** Perseverancia: también MÁS de 100 partidas válidas. */
export const PERSEVERANCE_MIN_VALID_GAMES = 101

export interface ChallengeMatchRow {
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

/** Victorias desc → win rate desc (exacto) → KDA acumulado desc (exacto). 0 = empate total. */
export function compareSpecialist(a: SpecialistChampion, b: SpecialistChampion): number {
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

/** Mejor campeón con los MISMOS criterios que la clasificación general (empate total → nombre). */
export function bestSpecialistChampion(valid: readonly TournamentMatch[]): SpecialistChampion | null {
  const list = championBreakdown(valid).sort((a, b) => compareSpecialist(a, b) || a.championName.localeCompare(b.championName))
  return list[0] ?? null
}

// ── Agregación por participante ─────────────────────────────────────────────────────

function streakInfo(b: StreakBlock | null): StreakInfo | null {
  return b ? { length: b.length, ...b.totals, startTs: b.startTs, endTs: b.endTs, kda: b.kda, perfectGames: b.perfectGames, active: b.active } : null
}

interface PlayerAccumulator {
  stats: Omit<PlayerChallengeStats, "games" | "wins" | "losses" | "kills" | "deaths" | "assists" | "kda" | "perfectGames" | "perfectRate" | "bestStreak" | "secondStreak" | "currentStreak" | "best" | "second" | "specialist" | "constantDays" | "gamesLastWeek">
  matches: TournamentMatch[]
}

export interface AggregateOptions {
  cfg: EventConfig
  nowMs: number
}

/** Agrega partidas por participante (incluye participantes sin partidas: fila con match_id null). */
export function aggregatePlayerStats(rows: ChallengeMatchRow[], { cfg, nowMs }: AggregateOptions): PlayerChallengeStats[] {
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
        matches: [],
      }
      players.set(key, p)
    }
    if (!r.match_id || r.game_start_timestamp === null || r.win === null) continue
    p.matches.push({
      matchId: r.match_id,
      ts: Number(r.game_start_timestamp),
      win: r.win,
      kills: r.kills ?? 0,
      deaths: r.deaths ?? 0,
      assists: r.assists ?? 0,
      championName: r.champion_name ?? "",
      duration: r.game_duration === null || r.game_duration === undefined ? null : Number(r.game_duration),
    })
  }

  const window = { fromMs: cfg.start.getTime(), toMs: cfg.end.getTime() }
  return [...players.values()].map(({ stats, matches }) => {
    const valid = validTournamentMatches(matches, window)
    const totals = sumKdaTotals(valid)
    const wins = valid.filter((m) => m.win).length
    const perfectGames = countPerfectKdaMatches(valid)
    const streaks = summarizeStreaks(valid)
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
      gamesLastWeek: gamesInLastWeek(valid, cfg, nowMs),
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

/** RF-66 — Especialista: participantes elegibles con al menos una partida válida. */
export function rankSpecialist(players: PlayerChallengeStats[]): ChallengeStanding[] {
  const list = players.filter((p) => isPrizeEligible(p) && p.specialist)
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

// ── Perseverancia (RF-70, RF-96) ────────────────────────────────────────────────────

export type PerseveranceState =
  /** Torneo en curso: clasificación provisional, sin ganador definitivo. */
  | "provisional"
  /** Torneo cerrado con un penúltimo elegible inequívoco. */
  | "final"
  /** Menos de dos participantes elegibles (al cierre: sin ganador; en curso: aún no hay candidato). */
  | "insufficient"
  /** Empate de ranking que impide identificar al penúltimo: resolución administrativa. */
  | "tie_pending"

/**
 * RF-96 — Fase del torneo para evaluar Perseverancia. El requisito de la última semana solo
 * puede cumplirse dentro de esa ventana, así que antes de ella queda "pendiente" (no incumplido).
 */
export type PerseverancePhase = "not_started" | "before_last_week" | "last_week" | "closed"

/**
 * Estado de un requisito: cumplido, en progreso (aún puede cumplirse), pendiente de evaluación
 * (todavía no se puede evaluar) o no cumplido (definitivo).
 */
export type RequirementState = "met" | "in_progress" | "pending" | "failed"

export interface PerseveranceRow {
  key: string
  alias: string
  generalPosition: number
  /** Posición entre los elegibles (provisionales o definitivos); null si no es elegible. */
  eligiblePosition: number | null
  games: number
  gamesLastWeek: number
  meetsGames: boolean
  meetsLastWeek: boolean
  /** Sin retiro, descalificación ni pérdida del derecho a premios. */
  meetsStatus: boolean
  gamesState: RequirementState
  lastWeekState: RequirementState
  /** Partidas que faltan para 101 (0 si cumple). */
  gamesMissing: number
  /** Partidas que faltan en la última semana para llegar a 5 (0 si cumple). */
  lastWeekMissing: number
  /** Elegible con la información disponible: definitivo al cierre, provisional antes. */
  eligible: boolean
}

export interface PerseveranceResult {
  state: PerseveranceState
  phase: PerseverancePhase
  rows: PerseveranceRow[]
  /** Candidato (provisional) o ganador (final). null si no hay. */
  candidateKey: string | null
  /** Claves empatadas cuando state = tie_pending. */
  tiedKeys: string[]
}

export function perseverancePhase(cfg: EventConfig, nowMs: number): PerseverancePhase {
  if (nowMs >= cfg.end.getTime()) return "closed"
  if (nowMs < cfg.start.getTime()) return "not_started"
  return nowMs >= lastWeekWindow(cfg).fromMs ? "last_week" : "before_last_week"
}

/** Requisitos de Perseverancia de un participante según la fase (misma regla en desafíos y perfil). */
export function perseveranceRequirements(
  p: Pick<PlayerChallengeStats, "games" | "gamesLastWeek" | "competitionStatus" | "prizeEligible" | "retiredMarker">,
  phase: PerseverancePhase,
) {
  const closed = phase === "closed"
  const meetsGames = p.games >= PERSEVERANCE_MIN_VALID_GAMES
  const meetsLastWeek = p.gamesLastWeek >= PERSEVERANCE_MIN_LAST_WEEK_GAMES
  const meetsStatus = isPrizeEligible(p)
  const gamesState: RequirementState = meetsGames ? "met" : closed ? "failed" : "in_progress"
  const lastWeekState: RequirementState = meetsLastWeek
    ? "met"
    : closed ? "failed" : phase === "last_week" ? "in_progress" : "pending"
  return {
    meetsGames,
    meetsLastWeek,
    meetsStatus,
    gamesState,
    lastWeekState,
    gamesMissing: Math.max(0, PERSEVERANCE_MIN_VALID_GAMES - p.games),
    lastWeekMissing: Math.max(0, PERSEVERANCE_MIN_LAST_WEEK_GAMES - p.gamesLastWeek),
    // Antes del cierre la actividad de la última semana todavía puede cumplirse: no excluye.
    eligible: meetsStatus && meetsGames && (closed ? meetsLastWeek : true),
  }
}

/**
 * Penúltimo del ranking general entre los elegibles, conservando el orden del ranking.
 * `ranking`: participantes en el orden del ranking general con su posición (empates comparten).
 * Antes del cierre el resultado es provisional: la actividad de la última semana queda
 * pendiente o en progreso y no excluye a nadie; al cierre todo se evalúa definitivamente.
 */
export function computePerseverance(
  ranking: { key: string; position: number }[],
  players: PlayerChallengeStats[],
  { cfg, nowMs }: AggregateOptions,
): PerseveranceResult {
  const byKey = new Map(players.map((p) => [p.key, p]))
  const phase = perseverancePhase(cfg, nowMs)
  const rows: PerseveranceRow[] = []
  for (const r of ranking) {
    const p = byKey.get(r.key)
    if (!p) continue
    rows.push({
      key: p.key,
      alias: p.alias,
      generalPosition: r.position,
      eligiblePosition: null,
      games: p.games,
      gamesLastWeek: p.gamesLastWeek,
      ...perseveranceRequirements(p, phase),
    })
  }
  const eligible = rows.filter((r) => r.eligible)
  eligible.forEach((r, i) => (r.eligiblePosition = i + 1))
  if (phase === "not_started" || eligible.length < 2) return { state: "insufficient", phase, rows, candidateKey: null, tiedKeys: [] }

  const penultimate = eligible[eligible.length - 2]
  const tiedKeys = eligible.filter((r) => r.generalPosition === penultimate.generalPosition).map((r) => r.key)
  if (tiedKeys.length > 1) return { state: "tie_pending", phase, rows, candidateKey: null, tiedKeys }
  return { state: phase === "closed" ? "final" : "provisional", phase, rows, candidateKey: penultimate.key, tiedKeys: [] }
}

// ── Respuesta completa ──────────────────────────────────────────────────────────────

export function buildChallenges(
  rows: ChallengeMatchRow[],
  opts: AggregateOptions & { constantDraw?: PrizeDrawRecord | null },
): Omit<ChallengesResponse, "generatedAt"> {
  const players = aggregatePlayerStats(rows, opts)
  const kda = rankKda(players)
  const constant = rankConstant(players)
  const summary = constantSummary([], opts.cfg, opts.nowMs)
  const tied = new Set(constantTiedLeaders(constant).map((s) => s.key))
  // Un sorteo solo es válido si su ganador está entre los empatados actuales.
  const draw = opts.constantDraw && tied.has(opts.constantDraw.winnerKey) ? opts.constantDraw : null
  return {
    kdaMinGames: KDA_MIN_VALID_GAMES,
    players,
    specialist: rankSpecialist(players),
    streak: rankStreak(players),
    kda: kda.standings,
    kdaPending: kda.pending,
    constant,
    constantDraw: draw,
    constantDays: { elapsed: summary.elapsedDays, remaining: summary.remainingDays, total: summary.totalDays },
  }
}
