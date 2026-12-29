/**
 * SoloGae Score v1 — Configuración central (ponderaciones y umbrales).
 *
 * Métrica propia y orientativa de SoloGae: no es oficial de Riot ni influye en ranking, LP, predicción,
 * premios, elegibilidad o sanciones. Los umbrales son referencias heurísticas iniciales, no estadísticas
 * de Riot. Si se cambia un valor, subir SOLO_SCORE_VERSION: la nota se calcula al leer (no se guarda en la
 * base), así que el cambio se aplica a todo el historial.
 */
export const SOLO_SCORE_VERSION = "v1"

export const SCORE_ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const
export type ScoreRole = (typeof SCORE_ROLES)[number]

export const SCORE_METRICS = ["kda", "kp", "farm", "damage", "vision"] as const
export type ScoreMetric = (typeof SCORE_METRICS)[number]

/** Ponderaciones en porcentaje entero (suman 100 por rol). 0 = la métrica no aplica al rol. */
export const SCORE_WEIGHTS: Record<ScoreRole, Record<ScoreMetric, number>> = {
  TOP: { kda: 25, kp: 15, farm: 25, damage: 25, vision: 10 },
  JUNGLE: { kda: 20, kp: 30, farm: 15, damage: 15, vision: 20 },
  MIDDLE: { kda: 25, kp: 20, farm: 20, damage: 25, vision: 10 },
  BOTTOM: { kda: 25, kp: 15, farm: 25, damage: 30, vision: 5 },
  UTILITY: { kda: 20, kp: 35, farm: 0, damage: 10, vision: 35 },
}

/** Referencias [bajo → 0 puntos, medio → 5 puntos, alto → 10 puntos]. */
export type ScoreThreshold = readonly [low: number, mid: number, high: number]

const KDA: ScoreThreshold = [0.5, 2.5, 5]
const LANE_FARM: ScoreThreshold = [3.5, 6.5, 9]
const LANE_VISION: ScoreThreshold = [0.25, 0.7, 1.4]

/** KP en fracción (0,25 = 25 %); farm, daño y visión por minuto. `null` = no aplica. */
export const SCORE_THRESHOLDS: Record<ScoreRole, Record<ScoreMetric, ScoreThreshold | null>> = {
  TOP: { kda: KDA, kp: [0.25, 0.45, 0.65], farm: LANE_FARM, damage: [250, 550, 900], vision: LANE_VISION },
  JUNGLE: { kda: KDA, kp: [0.35, 0.55, 0.8], farm: [2.5, 5.5, 8], damage: [200, 450, 750], vision: [0.4, 1, 2] },
  MIDDLE: { kda: KDA, kp: [0.3, 0.5, 0.75], farm: LANE_FARM, damage: [300, 650, 1050], vision: LANE_VISION },
  BOTTOM: { kda: KDA, kp: [0.3, 0.5, 0.75], farm: LANE_FARM, damage: [300, 650, 1100], vision: LANE_VISION },
  UTILITY: { kda: KDA, kp: [0.35, 0.6, 0.85], farm: null, damage: [100, 250, 500], vision: [0.8, 1.8, 3] },
}

/** Ponderación original mínima disponible (%) para mostrar una nota provisional. */
export const PROVISIONAL_MIN_WEIGHT = 80

/** Colores sobre la nota MOSTRADA (un decimal): rojo < 5,0 ≤ amarillo < 7,0 ≤ verde. */
export const SCORE_COLOR_LIMITS = { yellow: 5, green: 7 } as const
