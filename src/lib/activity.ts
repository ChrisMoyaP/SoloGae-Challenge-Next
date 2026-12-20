import { getEventLastInstant, toEventDateString, type EventConfig } from "@/constants/events"
import { addDays, startOfEventDay } from "@/lib/history/performanceSeries"
import type { TournamentMatch } from "./matchRules"

/**
 * RF-70 / RF-72 — Actividad diaria por participante, en días calendario de America/Santiago.
 *
 * Los días se agrupan por el timestamp REAL de inicio de cada partida (no por la fecha del
 * snapshot ni de la sincronización). Los días de 23/25 h por cambio de horario se resuelven
 * con `startOfEventDay` (zona del torneo). Recibe partidas VÁLIDAS (`validTournamentMatches`).
 */

/** El Constante: un día cuenta (1 punto) con al menos 3 partidas válidas. */
export const CONSTANT_MIN_GAMES_PER_DAY = 3
/**
 * Ventana final del torneo (últimos 7 días). La usaba Perseverancia (eliminada en el ciclo 6,
 * RF-C6-01); se conserva como estadística de actividad reutilizable.
 */
export const LAST_WEEK_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000

export function eventDayKey(ts: number): string {
  return toEventDateString(new Date(ts))
}

/** Días calendario del torneo (inclusive), en la zona del torneo. */
export function tournamentDays(cfg: EventConfig): string[] {
  const first = eventDayKey(cfg.start.getTime())
  const last = eventDayKey(getEventLastInstant(cfg).getTime())
  const days: string[] = []
  for (let d = first; d <= last && days.length < 400; d = addDays(d, 1)) days.push(d)
  return days
}

export function dailyGameCounts(validMatches: readonly TournamentMatch[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const m of validMatches) {
    const k = eventDayKey(m.ts)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return counts
}

export interface ConstantSummary {
  /** Días con ≥ 3 partidas válidas (puntos de constancia). */
  qualifiedDays: number
  /** Días del torneo transcurridos hasta hoy, incluido el día en curso. */
  elapsedDays: number
  remainingDays: number
  totalDays: number
  /** Constancia sobre días transcurridos (0–100); null si aún no empieza. */
  percent: number | null
  /** Partidas válidas del día en curso (0 si el torneo no está en curso). */
  todayGames: number
  /** Partidas que faltan para cumplir el día en curso (0 si ya cumplió o no hay día en curso). */
  todayMissing: number
}

export function constantSummary(validMatches: readonly TournamentMatch[], cfg: EventConfig, nowMs: number): ConstantSummary {
  const days = tournamentDays(cfg)
  const counts = dailyGameCounts(validMatches)
  const today = eventDayKey(nowMs)
  const inProgress = nowMs >= cfg.start.getTime() && nowMs < cfg.end.getTime()
  const elapsedDays = nowMs < cfg.start.getTime() ? 0 : days.filter((d) => d <= today).length
  const qualifiedDays = days.filter((d) => (counts.get(d) ?? 0) >= CONSTANT_MIN_GAMES_PER_DAY).length
  const todayGames = inProgress ? counts.get(today) ?? 0 : 0
  return {
    qualifiedDays,
    elapsedDays,
    remainingDays: days.length - elapsedDays,
    totalDays: days.length,
    percent: elapsedDays > 0 ? (qualifiedDays / elapsedDays) * 100 : null,
    todayGames,
    todayMissing: inProgress ? Math.max(0, CONSTANT_MIN_GAMES_PER_DAY - todayGames) : 0,
  }
}

export type CalendarDayStatus =
  /** ≥ 3 partidas (verde). */
  | "met"
  /** 1–2 partidas en un día ya cerrado (amarillo). */
  | "partial"
  /** Sin partidas, con la actividad del día conocida (gris). */
  | "none"
  /** Día en curso que aún no cumple (no es un incumplimiento). */
  | "in_progress"
  /** La información del día aún no está sincronizada. */
  | "unknown"
  /** Día futuro: nunca se muestra como incumplido. */
  | "future"

export interface CalendarDay {
  date: string
  games: number
  status: CalendarDayStatus
  isToday: boolean
}

/**
 * Calendario del torneo para el perfil (RF-72). `lastSyncMs` = última sincronización conocida:
 * los días posteriores sin partidas quedan como "unknown" en vez de "none".
 */
export function buildActivityCalendar(
  validMatches: readonly TournamentMatch[],
  cfg: EventConfig,
  nowMs: number,
  lastSyncMs: number | null,
): CalendarDay[] {
  const counts = dailyGameCounts(validMatches)
  const today = eventDayKey(nowMs)
  const coveredUntil = Math.min(nowMs, lastSyncMs ?? Number.NEGATIVE_INFINITY)
  return tournamentDays(cfg).map((date) => {
    const games = counts.get(date) ?? 0
    const isToday = date === today
    const dayStart = startOfEventDay(date)
    const dayEnd = startOfEventDay(addDays(date, 1))
    let status: CalendarDayStatus
    if (games >= CONSTANT_MIN_GAMES_PER_DAY) status = "met"
    else if (dayStart > nowMs) status = "future"
    else if (isToday) status = "in_progress"
    else if (games > 0) status = "partial"
    else status = dayEnd <= coveredUntil ? "none" : "unknown"
    return { date, games, status, isToday }
  })
}

/** Ventana de los últimos 7 días del torneo: [fin − 7 días, fin). */
export function lastWeekWindow(cfg: EventConfig): { fromMs: number; toMs: number } {
  const toMs = cfg.end.getTime()
  return { fromMs: Math.max(cfg.start.getTime(), toMs - LAST_WEEK_DAYS * DAY_MS), toMs }
}

/** Partidas válidas jugadas dentro de la última semana del torneo (hasta `nowMs`). */
export function gamesInLastWeek(validMatches: readonly TournamentMatch[], cfg: EventConfig, nowMs: number): number {
  const { fromMs, toMs } = lastWeekWindow(cfg)
  const until = Math.min(toMs, nowMs)
  return validMatches.filter((m) => m.ts >= fromMs && m.ts < until).length
}
