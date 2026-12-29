/**
 * Configuración del periodo del torneo.
 *
 * Fuente única: variables `NEXT_PUBLIC_EVENT_NAME`, `NEXT_PUBLIC_EVENT_START` y
 * `NEXT_PUBLIC_EVENT_END`. Next.js las inyecta (inline) en el bundle de cliente y de
 * servidor durante `next build`, por lo que ambos lados ven exactamente los mismos
 * valores. Consecuencia: cambiar las fechas requiere un nuevo build/redeploy.
 *
 * Intervalo semiabierto: [EVENT_START, EVENT_END). EVENT_END es el primer instante
 * que YA NO pertenece al torneo; en la UI se muestra el último instante incluido
 * (EVENT_END - 1 s, p. ej. "30 nov. 2026 23:59:59").
 *
 * No hay valores por defecto: si faltan o son inválidas, `getEventConfig()` lanza
 * `EventConfigError` con un mensaje descriptivo (falla explícita, nunca fechas antiguas).
 */

export const EVENT_TIME_ZONE = "America/Santiago"

export interface EventConfig {
  name: string
  start: Date
  end: Date
  startIso: string
  endIso: string
  /** Identificador estable del periodo (nombre + inicio + fin) para claves de caché. */
  periodKey: string
}

export type EventPhase = "before" | "active" | "finished"

export class EventConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "EventConfigError"
  }
}

// ISO 8601 con offset explícito obligatorio (Z o ±HH:MM). Sin offset la fecha se
// interpretaría en la zona del proceso y servidor/cliente podrían discrepar.
const ISO_WITH_OFFSET =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function parseEventDate(value: string | undefined, varName: string): Date {
  const raw = value?.trim()
  if (!raw) {
    throw new EventConfigError(
      `Falta la variable ${varName}. Define una fecha ISO 8601 con offset explícito, p. ej. 2026-11-23T00:00:00-03:00.`,
    )
  }
  const m = ISO_WITH_OFFSET.exec(raw)
  if (!m) {
    throw new EventConfigError(
      `${varName}="${raw}" no es una fecha ISO 8601 con offset explícito (formato esperado: YYYY-MM-DDTHH:mm:ss±HH:MM o ...Z).`,
    )
  }
  const [, y, mo, d, h, mi, s, , , oh, om] = m
  const year = Number(y)
  const month = Number(mo)
  const day = Number(d)
  const valid =
    month >= 1 && month <= 12 &&
    day >= 1 && day <= daysInMonth(year, month) &&
    Number(h) <= 23 && Number(mi) <= 59 && Number(s) <= 59 &&
    (oh === undefined || (Number(oh) <= 14 && Number(om) <= 59))
  const date = new Date(raw)
  if (!valid || Number.isNaN(date.getTime())) {
    throw new EventConfigError(`${varName}="${raw}" no es una fecha válida.`)
  }
  return date
}

export interface RawEventEnv {
  name?: string
  start?: string
  end?: string
}

function slug(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
}

export function parseEventConfig(env: RawEventEnv): EventConfig {
  const name = env.name?.trim()
  if (!name) {
    throw new EventConfigError("Falta la variable NEXT_PUBLIC_EVENT_NAME (nombre visible del torneo).")
  }
  const start = parseEventDate(env.start, "NEXT_PUBLIC_EVENT_START")
  const end = parseEventDate(env.end, "NEXT_PUBLIC_EVENT_END")
  if (end.getTime() <= start.getTime()) {
    throw new EventConfigError(
      `NEXT_PUBLIC_EVENT_END (${env.end}) debe ser posterior a NEXT_PUBLIC_EVENT_START (${env.start}).`,
    )
  }
  return {
    name,
    start,
    end,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    periodKey: `${slug(name) || "evento"}:${start.getTime()}:${end.getTime()}`,
  }
}

/**
 * Lee y valida la configuración. Los accesos a `process.env.NEXT_PUBLIC_*` deben ser
 * literales para que Next.js los reemplace en build.
 */
export function getEventConfig(): EventConfig {
  return parseEventConfig({
    name: process.env.NEXT_PUBLIC_EVENT_NAME,
    start: process.env.NEXT_PUBLIC_EVENT_START,
    end: process.env.NEXT_PUBLIC_EVENT_END,
  })
}

/** true si el instante (ms) pertenece a [start, end). */
export function isWithinEvent(timestampMs: number, cfg: EventConfig): boolean {
  return timestampMs >= cfg.start.getTime() && timestampMs < cfg.end.getTime()
}

export function getEventPhase(now: Date | number, cfg: EventConfig): EventPhase {
  const t = typeof now === "number" ? now : now.getTime()
  if (t < cfg.start.getTime()) return "before"
  if (t >= cfg.end.getTime()) return "finished"
  return "active"
}

/** Último instante incluido en el torneo (end - 1 s), solo para mostrar. */
export function getEventLastInstant(cfg: EventConfig): Date {
  return new Date(cfg.end.getTime() - 1000)
}

// ===== Formato en America/Santiago (idéntico en servidor y cliente) =====

const MONTHS_ES = ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."]

interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const zonedFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: EVENT_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hourCycle: "h23",
})

export function getZonedParts(date: Date): ZonedParts {
  const parts: Record<string, number> = {}
  for (const p of zonedFormatter.formatToParts(date)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value)
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  }
}

const pad2 = (n: number) => String(n).padStart(2, "0")

/** Fecha calendario (YYYY-MM-DD) en America/Santiago. Úsala para snapshot_date. */
export function toEventDateString(date: Date): string {
  const p = getZonedParts(date)
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
}

/** "23 nov. 2026" */
export function formatEventDate(date: Date): string {
  const p = getZonedParts(date)
  return `${p.day} ${MONTHS_ES[p.month - 1]} ${p.year}`
}

/** "30 nov. 2026 23:59:59" */
export function formatEventDateTime(date: Date): string {
  const p = getZonedParts(date)
  return `${formatEventDate(date)} ${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`
}

/** "21:30" — hora del torneo (RF-83). */
export function formatEventTime(date: Date | number): string {
  const p = getZonedParts(typeof date === "number" ? new Date(date) : date)
  return `${pad2(p.hour)}:${pad2(p.minute)}`
}

/** "23 nov." — día y mes en la zona del torneo (RF-83). */
export function formatEventDayMonth(date: Date | number): string {
  const p = getZonedParts(typeof date === "number" ? new Date(date) : date)
  return `${p.day} ${MONTHS_ES[p.month - 1]}`
}

/** "23 nov., 21:30" — fecha y hora de una partida en la zona del torneo (RF-83). */
export function formatEventShortDateTime(date: Date | number): string {
  return `${formatEventDayMonth(date)}, ${formatEventTime(date)}`
}

/**
 * "23 nov." para una fecha calendario YYYY-MM-DD (ya expresada en la zona del torneo, p. ej.
 * snapshot_date). No convierte zonas: no depende del navegador ni del servidor.
 */
export function formatCalendarDayMonth(isoDate: string): string {
  const [, m, d] = isoDate.split("-").map(Number)
  return m && d ? `${d} ${MONTHS_ES[m - 1]}` : isoDate
}

const MONTHS_LONG_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

/** RF-111 — "15 de enero de 2027" para una fecha calendario YYYY-MM-DD (sin conversión de zona). */
export function formatCalendarLongDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number)
  return y && m && d ? `${d} de ${MONTHS_LONG_ES[m - 1]} de ${y}` : isoDate
}

/** RF-111 — "15 de febrero de 2027, 23:59 h" en la zona del torneo (sin segundos). */
export function formatEventLongDateTime(date: Date | number): string {
  const p = getZonedParts(typeof date === "number" ? new Date(date) : date)
  return `${p.day} de ${MONTHS_LONG_ES[p.month - 1]} de ${p.year}, ${pad2(p.hour)}:${pad2(p.minute)} h`
}

/**
 * "23 nov. 2026 – 30 nov. 2026, 23:59 h" (fin = último instante incluido).
 * RF-111: sin segundos (solo presentación; el intervalo [START, END) no cambia).
 * Si el fin no es medianoche, se muestran las horas reales: "15 ene. 2027, 21:00 h – 14 feb. 2027, 21:00 h".
 */
export function formatEventRange(cfg: EventConfig): string {
  if (formatEventTime(cfg.end) !== "00:00") {
    return `${formatEventDate(cfg.start)}, ${formatEventTime(cfg.start)} h – ${formatEventDate(cfg.end)}, ${formatEventTime(cfg.end)} h`
  }
  const last = getEventLastInstant(cfg)
  return `${formatEventDate(cfg.start)} – ${formatEventDate(last)}, ${formatEventTime(last)} h`
}

/**
 * Rango de fechas calendario (America/Santiago) que cubre el torneo, para filtrar
 * `rank_snapshots.snapshot_date` (inclusive en ambos extremos).
 */
export function getEventSnapshotDateRange(cfg: EventConfig): { from: string; to: string } {
  return {
    from: toEventDateString(cfg.start),
    to: toEventDateString(getEventLastInstant(cfg)),
  }
}

/** Suma días a una fecha de calendario YYYY-MM-DD (sin zona horaria: aritmética de calendario). */
export function addCalendarDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** Días de snapshots que promedia la predicción (RF-80). */
export const PREDICTION_WINDOW_DAYS = 7

/**
 * RF-80 — Ventana de la predicción: exactamente los últimos 7 días de calendario (hora de Chile),
 * incluido el día de referencia, recortada al periodo del torneo. El día de referencia es "hoy"
 * o, si el torneo ya terminó, su último día. Antes del inicio la ventana queda vacía (from > to).
 */
export function getPredictionSnapshotWindow(today: string, cfg: EventConfig): { from: string; to: string } {
  const event = getEventSnapshotDateRange(cfg)
  const to = today < event.to ? today : event.to
  const sevenBack = addCalendarDays(to, -(PREDICTION_WINDOW_DAYS - 1))
  return { from: sevenBack > event.from ? sevenBack : event.from, to }
}

/** Prefija una clave de caché con el periodo para no mezclar datos de torneos distintos. */
export function eventCacheKey(base: string, cfg: EventConfig = getEventConfig()): string {
  return `${base}:${cfg.periodKey}`
}
