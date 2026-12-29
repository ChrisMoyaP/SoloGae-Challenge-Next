import {
  PROVISIONAL_MIN_WEIGHT, SCORE_COLOR_LIMITS, SCORE_METRICS, SCORE_ROLES, SCORE_THRESHOLDS, SCORE_WEIGHTS, SOLO_SCORE_VERSION,
  type ScoreMetric, type ScoreRole, type ScoreThreshold,
} from "@/constants/soloScore"
import { isRemake } from "@/lib/matchRules"
import type { Distinction, MatchPerformance, MetricScore } from "@/types/Performance"

/**
 * SoloGae Score — función central, determinista y versionada (configuración en constants/soloScore.ts).
 * Puramente informativa. No usa el resultado de la partida en la nota; solo para saber qué equipo perdió (ACE).
 * `null` significa dato desconocido y nunca se trata como 0.
 */
export interface ScorePlayer {
  teamId: number
  /** teamPosition de Riot; vacío o desconocido = sin evaluación. */
  role: string | null | undefined
  kills: number | null
  deaths: number | null
  assists: number | null
  /** Súbditos + monstruos. */
  cs: number | null
  damageToChampions: number | null
  visionScore: number | null
  /** KP informado por Riot: solo se usa si no se conocen los asesinatos de todo el equipo. */
  killParticipation?: number | null
}

const TEAM_SIZE = 5
/** Tolerancia de coma flotante: por debajo, dos notas son iguales (empate real). */
const TIE_EPSILON = 1e-9

const valid = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0

export function toScoreRole(role: string | null | undefined): ScoreRole | null {
  return SCORE_ROLES.find((r) => r === role) ?? null
}

/** Interpolación lineal entre bajo (0), medio (5) y alto (10), limitada a [0, 10]. */
export function normalizeMetric(value: number, [low, mid, high]: ScoreThreshold): number {
  if (value <= low) return 0
  if (value >= high) return 10
  return value < mid ? (5 * (value - low)) / (mid - low) : 5 + (5 * (value - mid)) / (high - mid)
}

/** KP del jugador `i`; `null` si su equipo no tuvo asesinatos o no se puede saber. */
function killParticipation(players: readonly ScorePlayer[], i: number): number | null {
  const p = players[i]
  const team = players.filter((x) => x.teamId === p.teamId)
  if (team.length === TEAM_SIZE && team.every((x) => valid(x.kills)) && valid(p.assists)) {
    const teamKills = team.reduce((sum, x) => sum + x.kills!, 0)
    return teamKills > 0 ? Math.min(1, (p.kills! + p.assists) / teamKills) : null
  }
  // Un 0 de Riot sin conocer al equipo es ambiguo (0 de participación o equipo sin asesinatos).
  return valid(p.killParticipation) && p.killParticipation > 0 ? Math.min(1, p.killParticipation) : null
}

function evaluatePlayer(players: readonly ScorePlayer[], i: number, durationSeconds: number | null): MatchPerformance {
  const p = players[i]
  const role = toScoreRole(p.role)
  const base = { version: SOLO_SCORE_VERSION, role, position: null, tied: false, distinctions: [] as Distinction[] }
  if (isRemake(durationSeconds)) return { ...base, status: "remake", score: null, metrics: [] }
  if (!role) return { ...base, status: "insufficient", score: null, metrics: [] }

  const minutes = valid(durationSeconds) && durationSeconds > 0 ? durationSeconds / 60 : null
  const perMinute = (v: number | null) => (valid(v) && minutes ? v / minutes : null)
  const values: Record<ScoreMetric, number | null> = {
    kda: valid(p.kills) && valid(p.deaths) && valid(p.assists) ? (p.kills + p.assists) / Math.max(1, p.deaths) : null,
    kp: killParticipation(players, i),
    farm: perMinute(p.cs),
    damage: perMinute(p.damageToChampions),
    vision: perMinute(p.visionScore),
  }

  const metrics: MetricScore[] = SCORE_METRICS.map((metric) => {
    const value = values[metric]
    const weight = SCORE_WEIGHTS[role][metric]
    const threshold = SCORE_THRESHOLDS[role][metric]
    return { metric, value, weight, appliedWeight: 0, score: weight > 0 && threshold && value !== null ? normalizeMetric(value, threshold) : null }
  })
  const total = metrics.reduce((sum, m) => sum + m.weight, 0)
  const available = metrics.reduce((sum, m) => sum + (m.score === null ? 0 : m.weight), 0)
  if (available * 100 < PROVISIONAL_MIN_WEIGHT * total) return { ...base, status: "insufficient", score: null, metrics }

  for (const m of metrics) if (m.score !== null) m.appliedWeight = (m.weight * 100) / available
  const score = metrics.reduce((sum, m) => sum + (m.score ?? 0) * m.weight, 0) / available
  return { ...base, status: available === total ? "final" : "provisional", score, metrics }
}

/**
 * Evalúa a los jugadores de una partida (mismo orden de entrada). Posición, MVP y ACE solo existen con diez
 * notas definitivas (5 contra 5); los empates comparten posición y distinción.
 */
export function evaluateMatch(players: readonly ScorePlayer[], durationSeconds: number | null, losingTeamId: number | null): MatchPerformance[] {
  const results = players.map((_, i) => evaluatePlayer(players, i, durationSeconds))
  const teams = new Set(players.map((p) => p.teamId))
  const comparable =
    players.length === TEAM_SIZE * 2 && teams.size === 2 &&
    [...teams].every((t) => players.filter((p) => p.teamId === t).length === TEAM_SIZE) &&
    results.every((r) => r.status === "final")
  if (!comparable) return results

  const scores = results.map((r) => r.score!)
  const best = Math.max(...scores)
  const bestLoser = Math.max(...scores.filter((_, i) => players[i].teamId === losingTeamId))
  results.forEach((r, i) => {
    r.position = 1 + scores.filter((s) => s > scores[i] + TIE_EPSILON).length
    r.tied = scores.some((s, j) => j !== i && Math.abs(s - scores[i]) <= TIE_EPSILON)
    if (best - scores[i] <= TIE_EPSILON) r.distinctions.push("MVP")
    if (players[i].teamId === losingTeamId && bestLoser - scores[i] <= TIE_EPSILON) r.distinctions.push("ACE")
  })
  return results
}

/** Nota mostrada: un decimal. */
export function roundScore(score: number): number {
  return Math.round((score + Number.EPSILON) * 10) / 10
}

export function scoreColor(score: number): "red" | "yellow" | "green" {
  const shown = roundScore(score)
  return shown >= SCORE_COLOR_LIMITS.green ? "green" : shown >= SCORE_COLOR_LIMITS.yellow ? "yellow" : "red"
}
