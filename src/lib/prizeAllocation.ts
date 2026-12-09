import type { EventConfig } from "@/constants/events"
import { PRIZE_CATEGORIES, type PrizeCategoryId } from "@/constants/prizes"
import type { ChallengeStanding, ChallengesResponse, PlayerChallengeStats, PrizeDrawRecord } from "@/types/Challenges"
import { compareByRank, type Rankable } from "@/utils/sortByRank"
import type { PrizeDistribution } from "@/utils/prizePool"
import { computePerseverance, type PerseveranceResult } from "./challenges"

/**
 * RF-117 / RF-118 — Asignación CENTRAL de premios. Única fuente de ganadores: la UI y las pruebas
 * llaman a `allocatePrizes`; ningún componente decide ganadores por su cuenta.
 *
 * Distingue: clasificación estadística (standings de /api/challenges) · elegibilidad general
 * (`isPrizeEligible`) · elegibilidad específica (mínimos de cada categoría) · ganador provisional
 * o definitivo · premio compartido · resolución administrativa pendiente · sin ganador.
 *
 * Orden obligatorio:
 *   1. Campeón general → excluido de TODOS los demás premios.
 *   2. Mejor Racha, Especialista y Mejor KDA → acumulables entre sí; excluyen al campeón.
 *      Empate persistente → premio compartido (todos cuentan como ganadores).
 *   3. El Constante → excluye al campeón y a los ganadores individuales. Varios líderes → sorteo
 *      verificable sobre los candidatos DEFINITIVOS (tras las exclusiones).
 *   4. Perseverancia → excluye a todos los ganadores anteriores (incluido El Constante).
 *
 * Empates pendientes: si una resolución pendiente puede cambiar el resultado de una etapa
 * posterior, esa etapa queda "blocked" (nunca se declara definitiva). Para saberlo se evalúa la
 * etapa con cada resolución posible: si todas dan el mismo resultado, no se bloquea.
 * Una resolución pendiente NO equivale a "sin ganador".
 */

export type AllocationPhase = "not_started" | "active" | "closed"

export type CategoryOutcome =
  /** El torneo aún no comienza. */
  | "not_started"
  /** En curso: candidato(s) provisional(es) que pueden cambiar (o aún sin candidatos). */
  | "provisional"
  /** Cerrado: ganador(es) definitivo(s). */
  | "final"
  /** Empate que requiere sorteo o resolución administrativa. */
  | "pending_resolution"
  /** Depende de una resolución pendiente de una etapa anterior. */
  | "blocked"
  /** Cerrado: definitivamente sin ganador. */
  | "no_winner"

export interface AllocationPerson {
  key: string
  alias: string
}

export interface CategoryAllocation {
  id: PrizeCategoryId
  outcome: CategoryOutcome
  /** Ganadores (o candidatos provisionales). Más de uno = premio compartido. */
  winners: AllocationPerson[]
  shared: boolean
  /** Candidatos de un empate pendiente de resolución. */
  tiedKeys: string[]
  /** Líder estadístico antes de exclusiones (puede no ser el ganador). */
  leaderKey: string | null
  /** Quien quedó fuera por haber ganado una categoría anterior: clave → categoría ganada. */
  excluded: Map<string, PrizeCategoryId>
  /** Etapa cuya resolución pendiente impide fijar el resultado. */
  blockedBy: PrizeCategoryId | null
  /** El ganador surge de un sorteo o resolución administrativa registrada. */
  resolvedByRecord: boolean
  /** Sorteo registrado que no coincide con los candidatos definitivos (se ignora). */
  recordMismatch: boolean
}

/** Entrada del ranking general (orden de /api/leaderboard, ya sin datos privados). */
export interface RankingEntry extends Rankable {
  key: string
  alias: string
  /** Puede optar a premios (no retirado, no descalificado, con derecho a premios). */
  eligible: boolean
  /** Partidas y victorias COMPETITIVAS del torneo (sin remakes ni suspensiones). */
  games: number
  wins: number
}

export interface AllocationInput {
  ranking: readonly RankingEntry[]
  challenges: Pick<ChallengesResponse, "players" | "specialist" | "streak" | "kda" | "constant" | "constantDraw" | "resolutions">
  cfg: EventConfig
  nowMs: number
}

export interface PrizeAllocation {
  phase: AllocationPhase
  categories: Record<PrizeCategoryId, CategoryAllocation>
  perseverance: PerseveranceResult
  /** Clave → categorías ganadas (incluye ganadores compartidos y provisionales). */
  wonBy: Map<string, PrizeCategoryId[]>
}

export function allocationPhase(cfg: EventConfig, nowMs: number): AllocationPhase {
  if (nowMs < cfg.start.getTime()) return "not_started"
  return nowMs >= cfg.end.getTime() ? "closed" : "active"
}

// ── RF-120 — Campeón general ───────────────────────────────────────────────────────────

/** Compara win rates exactos (sin redondeo). Sin partidas = 0 %. */
function compareWinRate(a: { games: number; wins: number }, b: { games: number; wins: number }): number {
  if (a.games > 0 && b.games > 0) return b.wins * a.games - a.wins * b.games
  const ra = a.games > 0 ? a.wins / a.games : 0
  const rb = b.games > 0 ? b.wins / b.games : 0
  return rb - ra
}

/**
 * 1) Rango · 2) división · 3) LP · 4) win rate válido del torneo · 5) victorias válidas.
 * 0 = empate exacto (pendiente de resolución individual). Nunca usa nombres ni ids.
 */
export function compareChampion(a: RankingEntry, b: RankingEntry): number {
  return compareByRank(a, b) || compareWinRate(a, b) || b.wins - a.wins
}

// ── Utilidades ─────────────────────────────────────────────────────────────────────────

const person = (s: { key: string; alias: string }): AllocationPerson => ({ key: s.key, alias: s.alias })

function emptyCategory(id: PrizeCategoryId, outcome: CategoryOutcome): CategoryAllocation {
  return {
    id, outcome, winners: [], shared: false, tiedKeys: [], leaderKey: null, excluded: new Map(), blockedBy: null,
    resolvedByRecord: false, recordMismatch: false,
  }
}

/** Mejor grupo restante de una clasificación (comparten posición = empate total). */
function bestRemaining(standings: readonly ChallengeStanding[], excluded: ReadonlyMap<string, PrizeCategoryId>, minValue: number) {
  const pool = standings.filter((s) => !excluded.has(s.key) && s.value >= minValue)
  if (pool.length === 0) return []
  const best = Math.min(...pool.map((s) => s.position))
  return pool.filter((s) => s.position === best)
}

function excludedAhead(standings: readonly ChallengeStanding[], excluded: ReadonlyMap<string, PrizeCategoryId>, winners: readonly AllocationPerson[]) {
  const out = new Map<string, PrizeCategoryId>()
  const bestWinner = winners.length ? Math.min(...winners.map((w) => standings.find((s) => s.key === w.key)?.position ?? Infinity)) : Infinity
  for (const s of standings) {
    const by = excluded.get(s.key)
    if (by && s.position <= bestWinner) out.set(s.key, by)
  }
  return out
}

const sameKeys = (a: readonly { key: string }[] | readonly string[], b: readonly { key: string }[] | readonly string[]) => {
  const ka = a.map((x) => (typeof x === "string" ? x : x.key)).sort()
  const kb = b.map((x) => (typeof x === "string" ? x : x.key)).sort()
  return ka.length === kb.length && ka.every((k, i) => k === kb[i])
}

const sameCategory = (a: CategoryAllocation, b: CategoryAllocation) =>
  a.outcome === b.outcome && sameKeys(a.winners, b.winners) && sameKeys(a.tiedKeys, b.tiedKeys)

// ── Etapas 2 a 4 con un conjunto concreto de exclusiones ───────────────────────────────

const INDIVIDUAL: { id: Extract<PrizeCategoryId, "streak" | "specialist" | "kda">; minValue: number }[] = [
  // Mejor Racha y Especialista exigen al menos una victoria; Mejor KDA ya exige 101 partidas.
  { id: "streak", minValue: 1 },
  { id: "specialist", minValue: 1 },
  { id: "kda", minValue: Number.NEGATIVE_INFINITY },
]

function individualStage(input: AllocationInput, phase: AllocationPhase, excluded: ReadonlyMap<string, PrizeCategoryId>) {
  const out = {} as Record<"streak" | "specialist" | "kda", CategoryAllocation>
  for (const { id, minValue } of INDIVIDUAL) {
    const standings = input.challenges[id]
    const winners = bestRemaining(standings, excluded, minValue).map(person)
    const c = emptyCategory(id, winners.length ? (phase === "closed" ? "final" : "provisional") : phase === "closed" ? "no_winner" : "provisional")
    c.winners = winners
    c.shared = winners.length > 1
    c.leaderKey = standings[0]?.key ?? null
    c.excluded = excludedAhead(standings, excluded, winners)
    out[id] = c
  }
  return out
}

function constantStage(input: AllocationInput, phase: AllocationPhase, excluded: ReadonlyMap<string, PrizeCategoryId>): CategoryAllocation {
  const standings = input.challenges.constant
  const leaders = bestRemaining(standings, excluded, 1)
  const c = emptyCategory("constant", phase === "closed" ? "no_winner" : "provisional")
  c.leaderKey = standings[0]?.key ?? null
  if (leaders.length === 0) {
    c.excluded = excludedAhead(standings, excluded, [])
    return c
  }
  c.excluded = excludedAhead(standings, excluded, leaders)
  if (leaders.length === 1) {
    c.winners = [person(leaders[0])]
    c.outcome = phase === "closed" ? "final" : "provisional"
    return c
  }
  // Varios líderes: sorteo verificable sobre el conjunto DEFINITIVO de candidatos.
  c.tiedKeys = leaders.map((l) => l.key)
  const draw = input.challenges.constantDraw
  if (phase === "closed" && draw) {
    const matches = sameKeys(draw.candidates, c.tiedKeys) && c.tiedKeys.includes(draw.winnerKey)
    if (matches) {
      const w = leaders.find((l) => l.key === draw.winnerKey)!
      c.winners = [person(w)]
      c.outcome = "final"
      c.resolvedByRecord = true
      return c
    }
    c.recordMismatch = true
  }
  c.outcome = phase === "closed" ? "pending_resolution" : "provisional"
  return c
}

function perseveranceStage(input: AllocationInput, excluded: ReadonlyMap<string, PrizeCategoryId>) {
  const result = computePerseverance(generalPositions(input.ranking), [...input.challenges.players], {
    cfg: input.cfg,
    nowMs: input.nowMs,
    excluded,
    resolution: input.challenges.resolutions?.perseverance ?? null,
  })
  const phase = allocationPhase(input.cfg, input.nowMs)
  const c = emptyCategory("perseverance", "provisional")
  const byKey = new Map(result.rows.map((r) => [r.key, r]))
  for (const r of result.rows) if (r.excludedBy) c.excluded.set(r.key, r.excludedBy as PrizeCategoryId)
  if (phase === "not_started") c.outcome = "not_started"
  else if (result.state === "insufficient") c.outcome = phase === "closed" ? "no_winner" : "provisional"
  else if (result.state === "tie_pending") {
    c.tiedKeys = result.tiedKeys
    c.outcome = phase === "closed" ? "pending_resolution" : "provisional"
  } else {
    const w = byKey.get(result.candidateKey!)!
    c.winners = [person(w)]
    c.outcome = result.state === "final" ? "final" : "provisional"
    c.resolvedByRecord = result.resolvedByRecord
  }
  return { category: c, result }
}

/** Posiciones del ranking general: comparten posición solo con el mismo rango, división y LP. */
export function generalPositions(ranking: readonly RankingEntry[]): { key: string; position: number }[] {
  let position = 0
  return ranking.map((r, i) => {
    if (i === 0 || compareByRank(ranking[i - 1], r) !== 0) position = i + 1
    return { key: r.key, position }
  })
}

interface DownstreamResult {
  individual: Record<"streak" | "specialist" | "kda", CategoryAllocation>
  constant: CategoryAllocation
  perseverance: CategoryAllocation
  perseveranceResult: PerseveranceResult
}

function withExclusions(base: ReadonlyMap<string, PrizeCategoryId>, keys: readonly string[], id: PrizeCategoryId) {
  const m = new Map(base)
  for (const k of keys) if (!m.has(k)) m.set(k, id)
  return m
}

/** Etapas 2–4 dado un campeón concreto (o ninguno). */
function downstream(input: AllocationInput, phase: AllocationPhase, championKeys: readonly string[]): DownstreamResult {
  let excluded = withExclusions(new Map(), championKeys, "champion")
  const individual = individualStage(input, phase, excluded)
  for (const id of ["streak", "specialist", "kda"] as const) {
    excluded = withExclusions(excluded, individual[id].winners.map((w) => w.key), id)
  }
  const constant = constantStage(input, phase, excluded)

  // Perseverancia: si El Constante tiene un empate sin resolver, se evalúa con cada ganador posible.
  const constantUnresolved = constant.winners.length === 0 && constant.tiedKeys.length > 1
  if (!constantUnresolved) {
    const p = perseveranceStage(input, withExclusions(excluded, constant.winners.map((w) => w.key), "constant"))
    return { individual, constant, perseverance: p.category, perseveranceResult: p.result }
  }
  const options = constant.tiedKeys.map((k) => perseveranceStage(input, withExclusions(excluded, [k], "constant")))
  const first = options[0]
  if (options.every((o) => sameCategory(o.category, first.category))) {
    return { individual, constant, perseverance: first.category, perseveranceResult: first.result }
  }
  const blocked = emptyCategory("perseverance", "blocked")
  blocked.blockedBy = "constant"
  return { individual, constant, perseverance: blocked, perseveranceResult: perseveranceStage(input, excluded).result }
}

// ── Asignación completa ────────────────────────────────────────────────────────────────

export function allocatePrizes(input: AllocationInput): PrizeAllocation {
  const phase = allocationPhase(input.cfg, input.nowMs)
  const champion = emptyCategory("champion", "provisional")
  const candidates = input.ranking.filter((r) => r.eligible)
  const sorted = [...candidates].sort(compareChampion)
  // Líder estadístico: primero del ranking (puede ser alguien sin derecho a premios).
  champion.leaderKey = input.ranking[0]?.key ?? null

  let championKeys: string[] = []
  let championUnresolved: string[] = []
  if (phase === "not_started") champion.outcome = "not_started"
  else if (sorted.length === 0) champion.outcome = phase === "closed" ? "no_winner" : "provisional"
  else {
    const top = sorted.filter((r) => compareChampion(r, sorted[0]) === 0)
    if (top.length === 1) {
      champion.winners = [person(top[0])]
      champion.outcome = phase === "closed" ? "final" : "provisional"
    } else {
      champion.tiedKeys = top.map((t) => t.key)
      const rec = input.challenges.resolutions?.champion
      if (phase === "closed" && rec && champion.tiedKeys.includes(rec.winnerKey)) {
        champion.winners = [person(top.find((t) => t.key === rec.winnerKey)!)]
        champion.outcome = "final"
        champion.resolvedByRecord = true
      } else {
        champion.outcome = phase === "closed" ? "pending_resolution" : "provisional"
        championUnresolved = champion.tiedKeys
      }
    }
    championKeys = champion.winners.map((w) => w.key)
  }

  let rest: DownstreamResult
  if (phase === "not_started") {
    rest = downstream(input, phase, [])
    for (const c of [rest.individual.streak, rest.individual.specialist, rest.individual.kda, rest.constant, rest.perseverance]) {
      Object.assign(c, { outcome: "not_started", winners: [], shared: false, tiedKeys: [] })
    }
  } else if (championUnresolved.length === 0) {
    rest = downstream(input, phase, championKeys)
  } else {
    // Campeón sin resolver: cada etapa posterior se evalúa con cada campeón posible.
    const options = championUnresolved.map((k) => downstream(input, phase, [k]))
    const pick = <T extends CategoryAllocation>(get: (d: DownstreamResult) => T, id: PrizeCategoryId): CategoryAllocation => {
      const first = get(options[0])
      if (options.every((o) => sameCategory(get(o), first))) return first
      const b = emptyCategory(id, "blocked")
      b.blockedBy = "champion"
      b.leaderKey = first.leaderKey
      return b
    }
    const base = options[0]
    rest = {
      individual: {
        streak: pick((d) => d.individual.streak, "streak"),
        specialist: pick((d) => d.individual.specialist, "specialist"),
        kda: pick((d) => d.individual.kda, "kda"),
      },
      constant: pick((d) => d.constant, "constant"),
      perseverance: pick((d) => d.perseverance, "perseverance"),
      perseveranceResult: base.perseveranceResult,
    }
  }

  const categories: Record<PrizeCategoryId, CategoryAllocation> = {
    champion,
    streak: rest.individual.streak,
    specialist: rest.individual.specialist,
    kda: rest.individual.kda,
    constant: rest.constant,
    perseverance: rest.perseverance,
  }
  const wonBy = new Map<string, PrizeCategoryId[]>()
  for (const c of PRIZE_CATEGORIES) {
    for (const w of categories[c.id].winners) wonBy.set(w.key, [...(wonBy.get(w.key) ?? []), c.id])
  }
  return { phase, categories, perseverance: rest.perseveranceResult, wonBy }
}

/** Entradas del ranking a partir de las filas del leaderboard y las estadísticas competitivas. */
export function rankingEntries<T extends {
  base: { alias: string; gameName: string; tagLine: string }
  data: { soloQ: { tier: string; rank: string; lp: number } | null }
  tournament?: { games: number; wins: number }
}>(rows: readonly T[], players: readonly PlayerChallengeStats[], eligible: (row: T) => boolean, keyOf: (row: T) => string): RankingEntry[] {
  const stats = new Map(players.map((p) => [p.key, p]))
  return rows.map((r) => {
    const key = keyOf(r)
    const p = stats.get(key)
    return {
      key,
      alias: r.base.alias || r.base.gameName,
      tier: r.data.soloQ?.tier ?? null,
      rank: r.data.soloQ?.rank ?? null,
      lp: r.data.soloQ?.lp ?? 0,
      eligible: eligible(r),
      games: p?.games ?? r.tournament?.games ?? 0,
      wins: p?.wins ?? r.tournament?.wins ?? 0,
    }
  })
}

// ── RF-119 / RF-121 — Montos finales ───────────────────────────────────────────────────

export interface CategoryAmount {
  id: PrizeCategoryId
  /** Monto de la distribución base. */
  base: number
  /** Monto recibido por redistribución (0 si no hubo). */
  redistributed: number
  /** Monto final de la categoría (0 si quedó sin ganador y se redistribuyó). */
  final: number
  /** Reparto entre ganadores (premio compartido: partes iguales; sobrante determinista). */
  shares: { key: string; alias: string; amount: number }[]
}

export interface FinalAmounts {
  valid: boolean
  /** "none": sin redistribución · "applied": aplicada · "pending": hay resoluciones pendientes · "pool_pending": no hay ningún ganador. */
  redistribution: "none" | "applied" | "pending" | "pool_pending"
  categories: Record<PrizeCategoryId, CategoryAmount>
  total: number
}

const RECEIVERS: PrizeCategoryId[] = ["streak", "specialist", "kda"]

/** Reparte `amount` pesos en `n` partes enteras; el sobrante (< n) va de a 1 a las primeras. */
export function splitEvenly(amount: number, n: number): number[] {
  if (n <= 0) return []
  const each = Math.floor(amount / n)
  const leftover = amount - each * n
  return Array.from({ length: n }, (_, i) => each + (i < leftover ? 1 : 0))
}

/**
 * Montos finales. Durante el torneo (o con resoluciones pendientes) se muestran los montos base:
 * nunca se redistribuye de forma definitiva antes del cierre ni con categorías pendientes.
 * Al cierre, el monto de cada categoría SIN GANADOR se reparte en partes iguales entre Mejor
 * Racha, Especialista y Mejor KDA que tengan ganador; si ninguna tiene, se suma al Campeón
 * general (única excepción al 50 %); si tampoco hay campeón, el pozo queda pendiente de
 * resolución administrativa. Después se divide cada monto final entre sus ganadores empatados.
 * Pesos enteros; el sobrante se asigna en el orden fijo de las categorías y, dentro de un premio
 * compartido, por Riot ID (no es un desempate competitivo). La suma es siempre el pozo exacto.
 */
export function computeFinalAmounts(distribution: PrizeDistribution, allocation: PrizeAllocation): FinalAmounts {
  const categories = {} as Record<PrizeCategoryId, CategoryAmount>
  for (const c of PRIZE_CATEGORIES) {
    const base = distribution.valid ? distribution.prizes.find((p) => p.id === c.id)?.amount ?? 0 : 0
    categories[c.id] = { id: c.id, base, redistributed: 0, final: base, shares: [] }
  }
  const result: FinalAmounts = { valid: distribution.valid, redistribution: "none", categories, total: distribution.total }
  if (!distribution.valid) return result

  const outcome = (id: PrizeCategoryId) => allocation.categories[id].outcome
  if (allocation.phase === "closed") {
    const unresolved = PRIZE_CATEGORIES.some((c) => outcome(c.id) === "pending_resolution" || outcome(c.id) === "blocked")
    const empty = PRIZE_CATEGORIES.filter((c) => outcome(c.id) === "no_winner").map((c) => c.id)
    if (empty.length > 0 && unresolved) {
      result.redistribution = "pending"
    } else if (empty.length > 0) {
      const amount = empty.reduce((s, id) => s + categories[id].base, 0)
      for (const id of empty) categories[id].final = 0
      const receivers = RECEIVERS.filter((id) => outcome(id) === "final")
      if (receivers.length > 0) {
        splitEvenly(amount, receivers.length).forEach((extra, i) => {
          categories[receivers[i]].redistributed = extra
          categories[receivers[i]].final += extra
        })
        result.redistribution = "applied"
      } else if (outcome("champion") === "final") {
        categories.champion.redistributed = amount
        categories.champion.final += amount
        result.redistribution = "applied"
      } else {
        // Sin ningún ganador: no se asigna nada; el pozo queda para resolución administrativa.
        for (const c of PRIZE_CATEGORIES) categories[c.id].final = 0
        result.redistribution = "pool_pending"
      }
    }
  }

  for (const c of PRIZE_CATEGORIES) {
    const winners = [...allocation.categories[c.id].winners].sort((a, b) => a.key.localeCompare(b.key))
    if (winners.length === 0 || result.redistribution === "pool_pending") continue
    const parts = splitEvenly(categories[c.id].final, winners.length)
    categories[c.id].shares = winners.map((w, i) => ({ key: w.key, alias: w.alias, amount: parts[i] }))
  }
  return result
}

/** Etiqueta breve del estado de una categoría. */
export function outcomeLabel(c: CategoryAllocation): string {
  switch (c.outcome) {
    case "not_started": return "Próximamente"
    case "provisional": return c.tiedKeys.length > 1 ? "Empate provisional" : c.shared ? "Compartido (provisional)" : "Provisional"
    case "final": return c.shared ? "Premio compartido" : "Resultado final"
    case "pending_resolution": return c.id === "constant" ? "Sorteo pendiente" : "Resolución pendiente"
    case "blocked": return "Pendiente de etapa anterior"
    case "no_winner": return "Sin ganador"
  }
}

export type { PrizeDrawRecord }
