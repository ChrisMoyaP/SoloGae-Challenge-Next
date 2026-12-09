/**
 * RF-113 — Origen de los datos mostrados (preparación para la DEMO pública).
 *
 * En esta rama (develop y derivadas) los datos competitivos son reales: ambos indicadores están
 * apagados y NO deben activarse. La rama `feature/sologae-demo` los conectará a su DEMO_MODE
 * (ver docs/INTEGRACION_DEMO_CICLO4.md). Son constantes literales: con `false` el compilador
 * elimina los avisos del bundle de producción.
 */
export const DATA_SOURCE_NOTICES = {
  /** Las estadísticas competitivas son ficticias (solo DEMO). */
  simulatedStats: false,
  /** El reproductor muestra una transmisión real de Twitch junto a datos ficticios (solo DEMO). */
  realStreamWithSimulatedStats: false,
} as const

export const SIMULATED_STATS_TEXT = "Estadísticas simuladas para esta demostración"
export const REAL_STREAM_TEXT = "Transmisión real de Twitch"
