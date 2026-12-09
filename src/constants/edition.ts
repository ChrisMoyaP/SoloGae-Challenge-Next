/**
 * Datos de la edición vigente que no dependen del periodo (RF-09).
 *
 * - Nombre y fechas del periodo: variables NEXT_PUBLIC_EVENT_* (ver src/constants/events.ts).
 * - Valores económicos y operativos de la edición: aquí, en un único lugar.
 * - Valores que solo la administración conoce en cada momento (pagos confirmados, mínimo de
 *   partidas, etc.): variables NEXT_PUBLIC_PRIZE_* opcionales. Sin valor → se muestran como
 *   estimados o "pendientes de confirmación"; nunca se inventan.
 *
 * Procedimiento para una nueva edición: docs/CONFIGURAR_EDICION.md.
 */

/** Número de edición (solo informativo). */
export const EDITION_NUMBER = 2

/** Valor de inscripción en pesos chilenos (enteros). Confirmado para SoloGae 2. */
export const ENTRY_FEE_CLP = 15_000

/**
 * Fechas oficiales anunciadas (día calendario). Se usan para informar; el periodo efectivo del
 * ranking lo definen NEXT_PUBLIC_EVENT_START/END (ver OFFICIAL_EVENT_PERIOD).
 * `end` es el ÚLTIMO DÍA INCLUIDO (no el límite exclusivo).
 */
export const ANNOUNCED_DATES = {
  paymentsFrom: "2027-01-10",
  start: "2027-01-15",
  end: "2027-02-15",
} as const

/**
 * RF-115 — Periodo oficial definitivo de SoloGae 2 (confirmado por la organización).
 * Intervalo semiabierto [startIso, endExclusiveIso): una partida pertenece al torneo si su
 * HORA DE INICIO cae dentro. El 15-feb-2027 está incluido completo; el 16-feb no es día de
 * competición (solo el límite técnico). Duración: 32 días calendario.
 *
 * Valores que la organización debe configurar en Vercel (este ciclo no modifica .env ni Vercel):
 *   NEXT_PUBLIC_EVENT_START=2027-01-15T00:00:00-03:00
 *   NEXT_PUBLIC_EVENT_END=2027-02-16T00:00:00-03:00
 * (En enero y febrero Chile continental usa UTC−3.)
 */
export const OFFICIAL_EVENT_PERIOD = {
  startIso: "2027-01-15T00:00:00-03:00",
  endExclusiveIso: "2027-02-16T00:00:00-03:00",
  lastDay: ANNOUNCED_DATES.end,
  timeZone: "America/Santiago",
  days: 32,
} as const

/** Entero >= 0 a partir de una variable opcional; null si falta o es inválida. */
export function parseOptionalCount(raw: string | undefined): number | null {
  const v = raw?.trim()
  if (!v || !/^\d{1,6}$/.test(v)) return null
  return Number(v)
}

/**
 * Cantidad de inscripciones con pago confirmado por la administración. Mientras no se
 * configure, el pozo se calcula como ESTIMADO con los participantes activos.
 * Acceso literal a process.env para que Next.js lo incruste en el build.
 */
export const CONFIRMED_PAYMENTS = parseOptionalCount(process.env.NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS)

// Ciclo 2: el mínimo de Mejor KDA es una regla confirmada (más de 100 partidas válidas) y vive en
// src/lib/challenges.ts (KDA_MIN_VALID_GAMES). NEXT_PUBLIC_PRIZE_KDA_MIN_GAMES ya no se usa.

const CLP = new Intl.NumberFormat("es-CL")

/** "$15.000" (pesos chilenos, sin decimales). */
export function formatClp(amount: number): string {
  return `$${CLP.format(Math.round(amount))}`
}
