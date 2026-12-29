import { toEventDateString } from "@/constants/events"

/**
 * RF-C7-03 — Franjas de 30 minutos para las capturas de rango.
 *
 * La franja se calcula en UTC (piso a :00 o :30). America/Santiago usa siempre desfases de horas
 * completas (UTC−3 en verano, UTC−4 en invierno), así que las franjas UTC coinciden con :00 y :30
 * de la hora de Chile también en los cambios de horario. El día de calendario (rank_snapshots) se
 * sigue calculando en America/Santiago con toEventDateString.
 */
export const SLOT_MS = 30 * 60_000

/** Inicio de la franja (ms) que contiene `ms`. */
export function slotStartMs(ms: number): number {
  return Math.floor(ms / SLOT_MS) * SLOT_MS
}

/** Franja como ISO UTC (clave de UNIQUE (participant_id, slot)). */
export function slotIso(ms: number): string {
  return new Date(slotStartMs(ms)).toISOString()
}

/** Día del torneo (YYYY-MM-DD, hora de Chile) al que pertenece la franja. */
export function slotEventDate(ms: number): string {
  return toEventDateString(new Date(slotStartMs(ms)))
}

/** Cantidad de franjas distintas que toca [startMs, endMs) (estimaciones y cobertura). */
export function slotsBetween(startMs: number, endMs: number): number {
  if (endMs <= startMs) return 0
  return (slotStartMs(endMs - 1) - slotStartMs(startMs)) / SLOT_MS + 1
}
