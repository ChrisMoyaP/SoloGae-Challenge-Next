/**
 * RF-123 — Periodos de suspensión y su efecto sobre las partidas competitivas.
 *
 * Durante una suspensión el participante no puede competir: las partidas INICIADAS dentro de un
 * periodo [inicio, término) no cuentan para nada competitivo (partidas válidas, victorias, win
 * rate, KDA, partidas perfectas, rachas, Especialista, El Constante, Perseverancia, mínimos ni
 * desempates). No se borran: siguen guardadas como información técnica.
 *
 * - Fuente: `participant_sanctions` (kind = 'suspension', starts_at / ends_at), nunca el estado
 *   actual del participante (una suspensión ya cumplida también excluye sus partidas).
 * - `ends_at` nulo: suspensión vigente sin término definido (excluye desde su inicio).
 * - Admite varias suspensiones y periodos superpuestos (basta con caer en uno).
 * - El rango y los LP siguen siendo los reales de Riot: no se reconstruyen ni se ajustan.
 *
 * Módulo puro (sin base de datos): lo usan la ruta de desafíos, el ranking y las pruebas.
 */
export interface SuspensionPeriod {
  /** Inicio (ms UTC, inclusive). */
  fromMs: number
  /** Término (ms UTC, exclusivo); null = sin término. */
  toMs: number | null
}

export interface SuspensionRow {
  participant_id: string
  starts_at: string | Date | null
  ends_at: string | Date | null
}

function toMs(v: string | Date | null): number | null {
  if (v === null || v === undefined) return null
  const ms = v instanceof Date ? v.getTime() : Date.parse(String(v))
  return Number.isFinite(ms) ? ms : null
}

/** Agrupa las filas de suspensión por participante. Filas sin inicio válido o invertidas se ignoran. */
export function groupSuspensions(rows: readonly SuspensionRow[]): Map<string, SuspensionPeriod[]> {
  const out = new Map<string, SuspensionPeriod[]>()
  for (const r of rows) {
    const fromMs = toMs(r.starts_at)
    if (fromMs === null || !r.participant_id) continue
    const end = toMs(r.ends_at)
    if (end !== null && end <= fromMs) continue
    const list = out.get(r.participant_id) ?? []
    list.push({ fromMs, toMs: end })
    out.set(r.participant_id, list)
  }
  return out
}

/** true si una partida iniciada en `ts` cae dentro de alguna suspensión. */
export function isDuringSuspension(ts: number, periods: readonly SuspensionPeriod[] | undefined): boolean {
  if (!periods || periods.length === 0) return false
  return periods.some((p) => ts >= p.fromMs && (p.toMs === null || ts < p.toMs))
}
