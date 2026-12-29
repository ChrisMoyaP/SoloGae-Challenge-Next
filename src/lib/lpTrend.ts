import sql from "@/lib/db"
import type { EventConfig } from "@/constants/events"
import { drawEventKey } from "@/lib/challenges"

/**
 * RF-01 (ciclo 10) — Tendencia: variación acumulada de LP en las últimas 24 h.
 *
 * Diferencia de `rank_value` (escala continua: un ascenso o descenso de división o liga no produce
 * saltos) entre el rango actual y la captura guardada más próxima a hace 24 h. Se usa `captured_at`
 * (hora real de la lectura en Riot), no la franja: una lectura reutilizada en varias franjas cuenta
 * una sola vez. Al comienzo del torneo la referencia es la primera captura disponible.
 */
export const LP_TREND_WINDOW_MS = 24 * 60 * 60_000
/** Margen por franjas omitidas o lecturas reutilizadas (hasta 6 h) alrededor de las 24 h. */
const LOOKBACK_MS = LP_TREND_WINDOW_MS + 6 * 60 * 60_000

export interface TrendReading {
  rankValue: number
  atMs: number
}

export interface LpTrend {
  delta: number
  /** Hora real de la lectura con la que se compara. */
  sinceIso: string
}

/** null = datos insuficientes: sin dos lecturas distintas o con la actual de hace más de 24 h. */
export function computeLpTrend(current: TrendReading | null, baseline: TrendReading | undefined, refMs: number): LpTrend | null {
  if (!current || !baseline) return null
  if (!Number.isFinite(current.atMs) || refMs - current.atMs > LP_TREND_WINDOW_MS) return null
  if (baseline.atMs >= current.atMs) return null
  return { delta: current.rankValue - baseline.rankValue, sinceIso: new Date(baseline.atMs).toISOString() }
}

/** Captura de referencia por participante (una consulta; no consulta Riot). */
export async function loadTrendBaselines(cfg: EventConfig, refMs: number): Promise<Map<string, TrendReading>> {
  const from = new Date(Math.max(refMs - LOOKBACK_MS, cfg.start.getTime())).toISOString()
  const to = new Date(refMs).toISOString()
  const target = new Date(refMs - LP_TREND_WINDOW_MS).toISOString()
  try {
    const rows = (await sql`
      SELECT DISTINCT ON (c.participant_id) c.participant_id, c.rank_value, c.captured_at
      FROM rank_snapshot_captures c
      WHERE c.event_key = ${drawEventKey(cfg)}
        AND c.slot >= ${from}::timestamptz
        AND c.slot <= ${to}::timestamptz
      ORDER BY c.participant_id, ABS(EXTRACT(EPOCH FROM (c.captured_at - ${target}::timestamptz)))
    `) as { participant_id: string; rank_value: number | string; captured_at: string | Date }[]
    return new Map(rows.map((r) => [r.participant_id, { rankValue: Number(r.rank_value), atMs: new Date(r.captured_at).getTime() }]))
  } catch (err) {
    // Sin la tabla (migración del ciclo 7 pendiente) no hay datos suficientes.
    if ((err as { code?: string })?.code === "42P01") return new Map()
    throw err
  }
}
