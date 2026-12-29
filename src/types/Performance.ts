import type { ScoreMetric, ScoreRole } from "@/constants/soloScore"

export interface MetricScore {
  metric: ScoreMetric
  /** Valor real: KDA, KP en fracción, o cantidad por minuto. `null` = dato no disponible. */
  value: number | null
  /** 0–10. `null` = no disponible o no aplica al rol. */
  score: number | null
  /** Ponderación original del rol (%). 0 = no aplica. */
  weight: number
  /** Ponderación usada (%): reajustada en notas provisionales. */
  appliedWeight: number
}

export type Distinction = "MVP" | "ACE"

/** SoloGae Score de un jugador en una partida. */
export interface MatchPerformance {
  /** final: todas las métricas · provisional: ≥ 80 % del peso · insufficient: "Sin evaluación" · remake: excluida. */
  status: "final" | "provisional" | "insufficient" | "remake"
  version: string
  /** Rol real en la partida (Riot teamPosition). `null` = desconocido. */
  role: ScoreRole | null
  /** Nota 0–10 sin redondear. */
  score: number | null
  metrics: MetricScore[]
  /** 1–10; solo si los diez jugadores tienen nota definitiva. */
  position: number | null
  /** Comparte la posición con otro jugador (misma nota sin redondear). */
  tied: boolean
  /** La primera es la principal (MVP antes que ACE). */
  distinctions: Distinction[]
}
