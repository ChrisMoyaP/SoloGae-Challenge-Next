import type { EventConfig } from "@/constants/events"

/**
 * RF-02 (ciclo 10) — Estimación orientativa del ganador. Puntaje 0–1 por componente, ponderado según
 * el avance del torneo y repartido entre los participantes elegibles (suma 100 %). No es una
 * probabilidad validada estadísticamente y no interviene en ranking, premios ni reglas.
 */
const DAY_MS = 86_400_000

export type PredictionWeights = Record<"rank" | "evolution" | "activity" | "winrate" | "consistency", number>

/** A mitad de torneo, los pesos propuestos; al inicio pesa más el crecimiento y al cierre el rango. */
const START: PredictionWeights = { rank: 0.28, evolution: 0.35, activity: 0.15, winrate: 0.12, consistency: 0.1 }
const MIDDLE: PredictionWeights = { rank: 0.4, evolution: 0.25, activity: 0.15, winrate: 0.1, consistency: 0.1 }
const END: PredictionWeights = { rank: 0.75, evolution: 0.15, activity: 0.05, winrate: 0.03, consistency: 0.02 }

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Avance del torneo: 0 antes o al inicio, 1 al terminar. */
export function tournamentProgress(nowMs: number, cfg: Pick<EventConfig, "start" | "end">): number {
  return clamp01((nowMs - cfg.start.getTime()) / (cfg.end.getTime() - cfg.start.getTime()))
}

export function predictionWeights(progress: number): PredictionWeights {
  const [from, to, t] = progress <= 0.5 ? [START, MIDDLE, progress * 2] : [MIDDLE, END, progress * 2 - 1]
  return {
    rank: lerp(from.rank, to.rank, t),
    evolution: lerp(from.evolution, to.evolution, t),
    activity: lerp(from.activity, to.activity, t),
    winrate: lerp(from.winrate, to.winrate, t),
    consistency: lerp(from.consistency, to.consistency, t),
  }
}

/** Factor por inactividad (solo afecta al componente de actividad). */
export function inactivityFactor(idleMs: number): number {
  const days = idleMs / DAY_MS
  if (days < 1) return 1
  if (days < 3) return 0.9
  if (days < 5) return 0.75
  if (days < 7) return 0.6
  if (days <= 10) return 0.4
  return 0.2
}

/** Partidas válidas de un día calendario (hora de Chile), en orden ascendente. */
export interface PredictionDay {
  games: number
  wins: number
  firstMs: number
  lastMs: number
}

const RECOVERY_PER_GAME = 0.1

/**
 * Actividad 0–1: cada pausa la limita al factor de inactividad y cada partida posterior recupera 0,1.
 * Se parte de 1 al inicio del torneo (nadie llega "inactivo") y nunca supera 1: jugar más no suma sin fin.
 */
export function activityLevel(days: readonly PredictionDay[], startMs: number, nowMs: number): number {
  let level = 1
  let last = startMs
  for (const d of days) {
    level = Math.min(level, inactivityFactor(d.firstMs - last))
    level = Math.min(1, level + d.games * RECOVERY_PER_GAME)
    last = d.lastMs
  }
  return Math.min(level, inactivityFactor(nowMs - last))
}

/**
 * Regularidad 0–1: días jugados sobre los transcurridos HASTA su última partida. La inactividad actual
 * no cuenta aquí (ya la penaliza la actividad). Suavizado para que un único día no valga 100 %.
 */
export function consistencyLevel(days: readonly PredictionDay[], startMs: number): number {
  if (days.length === 0) return 0.5
  const elapsed = Math.max(days.length, Math.floor((days[days.length - 1].lastMs - startMs) / DAY_MS) + 1)
  return (days.length + 1) / (elapsed + 2)
}

export interface PredictionInput {
  /** Valor continuo de rango + LP; null = sin rango conocido (datos insuficientes). */
  rankValue: number | null
  /** Rango al comienzo de la ventana de 7 días; null = sin historial. */
  baseline: { rankValue: number; days: number } | null
  days: readonly PredictionDay[]
}

const PRIOR_GAMES = 10

function score(p: PredictionInput & { rankValue: number }, leader: number, weights: PredictionWeights, progress: number, startMs: number, nowMs: number): number {
  // Distancia al líder relativa a lo remontable: ~26 LP/día × 30 días ≈ 800 LP al inicio → 100 al cierre.
  const rank = Math.exp(-(leader - p.rankValue) / lerp(800, 100, progress))
  // LP por día (mínimo 3 días para que un solo día bueno no extrapole). Sin historial: neutro.
  const perDay = p.baseline ? (p.rankValue - p.baseline.rankValue) / Math.max(3, p.baseline.days) : 0
  const evolution = clamp01(0.5 + perDay / 100)
  // Jugar mucho perdiendo LP no suma: actividad y regularidad se reducen hasta el 40 %.
  const progressCredit = Math.max(0.4, Math.min(1, 1 + perDay / 40))
  const games = p.days.reduce((s, d) => s + d.games, 0)
  const wins = p.days.reduce((s, d) => s + d.wins, 0)
  // Winrate ajustado por muestra (10 partidas virtuales al 50 %), con 35 % → 0 y 65 % → 1.
  const winrate = clamp01(((wins + PRIOR_GAMES / 2) / (games + PRIOR_GAMES) - 0.35) / 0.3)
  return (
    weights.rank * rank +
    weights.evolution * evolution +
    weights.activity * activityLevel(p.days, startMs, nowMs) * progressCredit +
    weights.winrate * winrate +
    weights.consistency * consistencyLevel(p.days, startMs) * progressCredit
  )
}

/** Porcentajes (suman 100) en el orden de entrada; null = datos insuficientes, no una opción baja. */
export function predictShares(inputs: readonly PredictionInput[], cfg: Pick<EventConfig, "start" | "end">, nowMs: number): (number | null)[] {
  const refMs = Math.min(nowMs, cfg.end.getTime())
  const progress = tournamentProgress(refMs, cfg)
  const weights = predictionWeights(progress)
  const leader = Math.max(...inputs.map((p) => p.rankValue ?? -Infinity))
  // Reparto exponencial: con el torneo avanzado las diferencias de puntaje separan más.
  const sharpness = lerp(5, 12, progress)
  const strengths = inputs.map((p) =>
    p.rankValue === null ? null : Math.exp(sharpness * score({ ...p, rankValue: p.rankValue }, leader, weights, progress, cfg.start.getTime(), refMs)),
  )
  const total = strengths.reduce<number>((s, x) => s + (x ?? 0), 0)
  return strengths.map((x) => (x === null ? null : (x / total) * 100))
}
