import type { EventConfig } from "@/constants/events"
import { calcKda, compareKdaTotals, countPerfectKdaMatches, perfectKdaRate, sumKdaTotals } from "@/utils/kda"
import {
  constantSummary, dailyGameCounts, gamesInLastWeek, lastWeekWindow, CONSTANT_MIN_GAMES_PER_DAY, PERSEVERANCE_MIN_LAST_WEEK_GAMES,
} from "./activity"
import { isPrizeEligible, parseBool, parseCompetitionStatus } from "./eligibility"
import { validTournamentMatches, type TournamentMatch } from "./matchRules"
import type { SuspensionPeriod } from "./suspensions"
import { summarizeStreaks, type StreakBlock } from "./streaks"
import type {
  ChallengeStanding,
  ChallengesResponse,
  KdaPendingEntry,
  SpecialistPendingInfo,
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

/** Mejor KDA: requiere MÁS de 100 partidas válidas (101 o más). */
export const KDA_MIN_VALID_GAMES = 101
/** Perseverancia: también MÁS de 100 partidas válidas. */
export const PERSEVERANCE_MIN_VALID_GAMES = 101
/** RF-116 — Especialista: al menos 50 partidas válidas con el MISMO campeón. */
export const SPECIALIST_MIN_CHAMPION_GAMES = 50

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

/**
 * RF-116 — Mejor campeón ELEGIBLE (≥ 50 partidas válidas con él), con los MISMOS criterios que
 * la clasificación: se evalúan todos los campeones que cumplen el mínimo y gana el de más
 * victorias (no necesariamente el más jugado). Empate total entre campeones de un mismo
 * jugador → nombre (no afecta a la competencia entre participantes: valores idénticos).
 */
export function bestSpecialistChampion(valid: readonly TournamentMatch[]): SpecialistChampion | null {
  const list = championBreakdown(valid)
    .filter((c) => c.games >= SPECIALIST_MIN_CHAMPION_GAMES)
    .sort((a, b) => compareSpecialist(a, b) || a.championName.localeCompare(b.championName))
  return list[0] ?? null
}

/** RF-116 — Si ningún campeón cumple el mínimo: el más cercano (más partidas, luego victorias). */
export function specialistPendingChampion(valid: readonly TournamentMatch[]): SpecialistPendingInfo | null {
  const list = championBreakdown(valid)
  if (list.length === 0 || list.some((c) => c.games >= SPECIALIST_MIN_CHAMPION_GAMES)) return null
  const best = list.sort((a, b) => b.games - a.games || b.wins - a.wins || a.championName.localeCompare(b.championName))[0]
  return { championName: best.championName, games: best.games, wins: best.wins, remaining: SPECIALIST_MIN_CHAMPION_GAMES - best.games }
}

// ── Agregación por participante ─────────────────────────────────────────────────────

function streakInfo(b: StreakBlock | null): StreakInfo | null {
  return b ? { length: b.length, ...b.totals, startTs: b.startTs, endTs: b.endTs, kda: b.kda, perfectGames: b.perfectGames, active: b.active } : null
}

interface PlayerAccumulator {
  stats: Omit<PlayerChallengeStats, "games" | "wins" | "losses" | "kills" | "deaths" | "assists" | "kda" | "perfectGames" | "perfectRate" | "bestStreak" | "secondStreak" | "currentStreak" | "best" | "second" | "specialist" | "specialistPending" | "constantDays" | "gamesLastWeek">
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
export function aggregatePlayerStats(rows: ChallengeMatchRow[], { cfg, nowMs, suspensions }: AggregateOptions): PlayerChallengeStats[] {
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
  return [...players.values()].map(({ stats, participantId, matches }) => {
    const periods = participantId ? suspensions?.get(participantId) : undefined
    const valid = validTournamentMatches(matches, window, periods)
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
      specialistPending: specialistPendingChampion(valid),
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

/** RF-66/RF-116 — Especialista: participantes elegibles con un campeón de ≥ 50 partidas válidas. */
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
  /** RF-122 — Categoría ya ganada que lo excluye de Perseverancia (null si no). */
  excludedBy: string | null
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
  /** true si el ganador surge de una resolución administrativa registrada. */
  resolvedByRecord: boolean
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

export interface PerseveranceOptions extends AggregateOptions {
  /** RF-122 — Ganadores de categorías anteriores (clave → categoría): quedan excluidos. */
  excluded?: ReadonlyMap<string, string>
  /** Resolución administrativa registrada de un empate persistente (solo válida al cierre). */
  resolution?: PrizeDrawRecord | null
}

/**
 * RF-70 / RF-96 / RF-122 — Penúltimo participante elegible del ranking restante.
 *
 * `ranking`: participantes en el orden del ranking general con su posición (comparten posición
 * solo con el mismo rango, división y LP). Orden de Perseverancia: posición general y, SOLO para
 * ordenar a quienes comparten posición: 1) más partidas válidas en la última semana, 2) más
 * partidas válidas en el torneo. No altera el ranking general ni otros premios.
 * Si persiste un empate que impide identificar al penúltimo → pendiente de resolución
 * administrativa (salvo resolución registrada al cierre). Menos de dos elegibles → sin ganador.
 * Antes del cierre el resultado es provisional.
 */
export function computePerseverance(
  ranking: { key: string; position: number }[],
  players: PlayerChallengeStats[],
  { cfg, nowMs, excluded, resolution }: PerseveranceOptions,
): PerseveranceResult {
  const byKey = new Map(players.map((p) => [p.key, p]))
  const phase = perseverancePhase(cfg, nowMs)
  const rows: PerseveranceRow[] = []
  for (const r of ranking) {
    const p = byKey.get(r.key)
    if (!p) continue
    const req = perseveranceRequirements(p, phase)
    const excludedBy = excluded?.get(p.key) ?? null
    rows.push({
      key: p.key,
      alias: p.alias,
      generalPosition: r.position,
      eligiblePosition: null,
      games: p.games,
      gamesLastWeek: p.gamesLastWeek,
      ...req,
      excludedBy,
      eligible: req.eligible && excludedBy === null,
    })
  }
  const cmp = (a: PerseveranceRow, b: PerseveranceRow) =>
    a.generalPosition - b.generalPosition || b.gamesLastWeek - a.gamesLastWeek || b.games - a.games
  const eligible = rows.filter((r) => r.eligible).sort((a, b) => cmp(a, b) || a.alias.localeCompare(b.alias, "es"))
  eligible.forEach((r, i) => (r.eligiblePosition = i + 1))
  const none = { phase, rows, candidateKey: null, tiedKeys: [], resolvedByRecord: false }
  if (phase === "not_started" || eligible.length < 2) return { state: "insufficient", ...none }

  const n = eligible.length
  const penultimate = eligible[n - 2]
  const tiedKeys = eligible.filter((r) => cmp(r, penultimate) === 0).map((r) => r.key)
  if (tiedKeys.length > 1) {
    if (phase === "closed" && resolution && tiedKeys.includes(resolution.winnerKey)) {
      return { state: "final", phase, rows, candidateKey: resolution.winnerKey, tiedKeys, resolvedByRecord: true }
    }
    return { state: "tie_pending", ...none, tiedKeys }
  }
  return { state: phase === "closed" ? "final" : "provisional", ...none, candidateKey: penultimate.key }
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
    specialistMinGames: SPECIALIST_MIN_CHAMPION_GAMES,
    players,
    specialist: rankSpecialist(players),
    specialistPending: players
      .filter((p) => isPrizeEligible(p) && !p.specialist && p.specialistPending)
      .sort((a, b) => a.specialistPending!.remaining - b.specialistPending!.remaining || b.specialistPending!.wins - a.specialistPending!.wins || a.alias.localeCompare(b.alias, "es"))
      .map((p) => ({ key: p.key, alias: p.alias, ...p.specialistPending! })),
    streak: rankStreak(players),
    kda: kda.standings,
    kdaPending: kda.pending,
    constant,
    constantDraw: record("constant"),
    resolutions: { champion: record("champion"), perseverance: record("perseverance") },
    constantDays: { elapsed: summary.elapsedDays, remaining: summary.remainingDays, total: summary.totalDays },
  }
}
