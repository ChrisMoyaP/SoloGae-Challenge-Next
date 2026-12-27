export interface PredictionEntry {
  alias: string
  gameName: string
  tagLine: string
  /** Porcentaje estimado (suma 100 entre los elegibles con datos); null = datos insuficientes. */
  pct: number | null
  /** Winrate real del torneo, sin ajustar por muestra (0 sin partidas). */
  winrate: number
}
