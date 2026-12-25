import { roundScore } from "@/lib/soloScore"
import type { MatchSummary } from "@/types/MatchSummary"

/** Dato desconocido (no registrado o aún no calculado). Nunca se usa para un 0 real. */
export const UNKNOWN = "—"

const integer = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0, useGrouping: true })

export function formatCount(v: number | null | undefined): string {
  return v == null ? UNKNOWN : integer.format(v)
}

/** "23.931", o "≈ 23.931" si se recuperó de daño/min × duración. */
export function formatDamage(v: number | null | undefined, estimated = false): string {
  return v == null ? UNKNOWN : `${estimated ? "≈ " : ""}${integer.format(v)}`
}

export function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

/** CS totales = súbditos + monstruos de jungla; `null` si los monstruos no se registraron. */
export function csTotal(m: Pick<MatchSummary, "totalMinionsKilled" | "neutralMinionsKilled">): number | null {
  return m.neutralMinionsKilled == null ? null : m.totalMinionsKilled + m.neutralMinionsKilled
}

export function perMinute(value: number | null, seconds: number): string {
  return value !== null && seconds > 0 ? (value / (seconds / 60)).toFixed(1) : UNKNOWN
}

/** Porcentaje respecto al máximo de los diez jugadores; `null` sin referencia válida (no se dibuja barra). */
export function barPercent(value: number | null | undefined, max: number | null | undefined): number | null {
  if (value == null || max == null || max <= 0) return null
  return Math.min(100, Math.max(0, Math.round((value / max) * 100)))
}

export function formatScore(v: number | null | undefined): string {
  return v == null ? UNKNOWN : roundScore(v).toFixed(1)
}

export function formatPosition(v: number | null | undefined): string {
  return v == null ? UNKNOWN : `${v}.º`
}
