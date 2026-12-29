import { streakTimeline, type TournamentMatch } from "@/lib/matchRules"
import { EVENT_TIME_ZONE, getZonedParts, toEventDateString } from "@/constants/events"
import { calcKda } from "@/utils/kda"

/**
 * Series de rendimiento reconstruidas desde el historial de partidas (RF-58, RF-59).
 *
 * - Cada partida se asigna a su intervalo según su `gameStartTimestamp` REAL (UTC), nunca
 *   según la fecha de importación. Una ingesta tardía distribuye las partidas en sus días.
 * - Intervalos calculados en America/Santiago (zona de referencia del torneo). Los días se
 *   recorren como fechas calendario (seguro ante cambios de horario de verano); las horas
 *   se recorren por horas UTC y se etiquetan en hora de Santiago.
 * - Métricas de intervalo (partidas, V/D, win rate, KDA del intervalo) se distinguen de las
 *   acumuladas (desde el inicio del rango). Win rate y KDA se calculan sobre totales,
 *   nunca promediando porcentajes ni ratios.
 * - Estado del intervalo: `played` (hubo partidas), `no_games` (cubierto por la
 *   sincronización y sin partidas) o `no_data` (fuera del torneo, en el futuro o posterior a
 *   la última sincronización: no se sabe si hubo partidas).
 * - LP y rango NO se reconstruyen: la API de Riot no entrega LP históricos por partida.
 */

export type Granularity = "hour" | "day"
export type BucketStatus = "played" | "no_games" | "no_data"

export interface HistoryMatch {
  matchId: string
  ts: number
  win: boolean
  kills: number
  deaths: number
  assists: number
  championName?: string
  /** Posición de Riot (TOP, JUNGLE…); vacía o ausente si no se conoce. */
  teamPosition?: string | null
  /** 100 = lado azul, 200 = lado rojo. */
  teamId?: number
  /** Duración en segundos (RF-63: identifica remakes, que se excluyen). */
  duration?: number | null
  /** Derrota que no corta la racha (`isExcusedLoss`). */
  excusedLoss?: boolean
  /** Remake provocado por el participante: corta la racha y no cuenta como partida. */
  ownRemake?: boolean
}

export interface PerformanceBucket {
  /** Inicio del intervalo (ms UTC). */
  startMs: number
  /** Clave estable: "2026-12-01" o "2026-12-01T14". */
  key: string
  /** Etiqueta corta para el eje: "01/12" o "14:00". */
  label: string
  /** Etiqueta completa para el tooltip: "lun 1 dic 2026, 14:00". */
  fullLabel: string
  status: BucketStatus
  games: number
  wins: number
  losses: number
  kills: number
  deaths: number
  assists: number
  /** Win rate del intervalo (0–100); null sin partidas. */
  winrate: number | null
  /** KDA del intervalo; null sin partidas. */
  kda: number | null
  cumGames: number
  cumWins: number
  cumWinrate: number | null
  cumKda: number | null
  /** Racha de victorias vigente al cierre del intervalo. */
  streak: number
  /** Mejor racha alcanzada hasta el cierre del intervalo. */
  bestStreak: number
}

export interface SeriesRange {
  fromMs: number
  /** Exclusivo. */
  toMs: number
}

export interface BuildSeriesOptions {
  matches: HistoryMatch[]
  granularity: Granularity
  range: SeriesRange
  /** Periodo del torneo; fuera de él los intervalos son `no_data`. */
  event: SeriesRange
  /** Momento actual (ms). Intervalos que empiezan después son `no_data`. */
  nowMs: number
  /** Última sincronización de partidas (ms) o null si nunca se sincronizó. */
  lastSyncMs: number | null
  /** Tope de intervalos para no saturar el gráfico. */
  maxBuckets?: number
}

const HOUR = 3_600_000
const DAY = 86_400_000
export const DEFAULT_MAX_BUCKETS = 800

const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"]
const pad = (n: number) => String(n).padStart(2, "0")

/** Suma días a una fecha calendario YYYY-MM-DD (aritmética de calendario, sin zona). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

const offsetFormatter = new Intl.DateTimeFormat("en-US", { timeZone: EVENT_TIME_ZONE, timeZoneName: "longOffset" })

/** Desfase (minutos) de America/Santiago en un instante. */
function zoneOffsetMinutes(ms: number): number {
  const name = offsetFormatter.formatToParts(new Date(ms)).find((p) => p.type === "timeZoneName")?.value ?? "GMT"
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name)
  if (!m) return 0
  const sign = m[1] === "-" ? -1 : 1
  return sign * (Number(m[2]) * 60 + Number(m[3] ?? 0))
}

/** Primer instante (ms UTC) del día calendario `date` en America/Santiago. */
export function startOfEventDay(date: string): number {
  const [y, m, d] = date.split("-").map(Number)
  const guess = Date.UTC(y, m - 1, d)
  // Dos iteraciones bastan para converger incluso en el día de cambio de horario.
  let t = guess - zoneOffsetMinutes(guess) * 60_000
  t = guess - zoneOffsetMinutes(t) * 60_000
  // Si medianoche no existe (salto de horario), el día empieza en la primera hora válida.
  while (toEventDateString(new Date(t)) !== date && t < guess + DAY) t += HOUR
  while (toEventDateString(new Date(t - HOUR)) === date) t -= HOUR
  return t
}

function hourKey(ms: number): string {
  const p = getZonedParts(new Date(ms))
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}`
}

function dayLabels(date: string, startMs: number): { label: string; fullLabel: string } {
  const [, m, d] = date.split("-").map(Number)
  const weekday = WEEKDAYS[new Date(startMs + 12 * HOUR).getUTCDay()]
  const y = date.slice(0, 4)
  return { label: `${pad(d)}/${pad(m)}`, fullLabel: `${weekday} ${d} ${MONTHS[m - 1]} ${y}` }
}

function hourLabels(ms: number): { label: string; fullLabel: string } {
  const p = getZonedParts(new Date(ms))
  return {
    label: `${pad(p.hour)}:00`,
    fullLabel: `${p.day} ${MONTHS[p.month - 1]} ${p.year}, ${pad(p.hour)}:00–${pad(p.hour)}:59`,
  }
}

interface RawBucket {
  startMs: number
  endMs: number
  key: string
  label: string
  fullLabel: string
}

function enumerateBuckets(granularity: Granularity, range: SeriesRange, max: number): RawBucket[] {
  const out: RawBucket[] = []
  if (range.toMs <= range.fromMs) return out
  if (granularity === "day") {
    let date = toEventDateString(new Date(range.fromMs))
    const last = toEventDateString(new Date(range.toMs - 1))
    while (date <= last && out.length < max) {
      const startMs = startOfEventDay(date)
      const next = addDays(date, 1)
      out.push({ startMs, endMs: startOfEventDay(next), key: date, ...dayLabels(date, startMs) })
      date = next
    }
    return out
  }
  let t = Math.floor(range.fromMs / HOUR) * HOUR
  while (t < range.toMs && out.length < max) {
    out.push({ startMs: t, endMs: t + HOUR, key: hourKey(t), ...hourLabels(t) })
    t += HOUR
  }
  return out
}

/**
 * Elimina duplicados por matchId, excluye remakes (no suman ni cortan rachas) y ordena
 * cronológicamente. RF-76: delega en `validTournamentMatches`, la misma regla de los premios
 * y del ranking (antes conservaba el último duplicado y no validaba `win`).
 */
export function normalizeMatches<T extends HistoryMatch>(matches: readonly T[], keepOwnRemakes = false): T[] {
  const byRef = new Map<TournamentMatch, T>()
  const asTournament = matches.map((m) => {
    const t: TournamentMatch = { ...m, championName: m?.championName ?? "", duration: m?.duration ?? null }
    byRef.set(t, m)
    return t
  })
  return streakTimeline(asTournament).filter((t) => keepOwnRemakes || !t.ownRemake).map((t) => byRef.get(t)!)
}

/** Misma regla que `summarizeStreaks`: una derrota excusada ni suma ni corta. */
const nextStreak = (streak: number, m: HistoryMatch) => (m.ownRemake ? 0 : m.win ? streak + 1 : m.excusedLoss ? streak : 0)

export function buildPerformanceSeries(opts: BuildSeriesOptions): PerformanceBucket[] {
  const max = opts.maxBuckets ?? DEFAULT_MAX_BUCKETS
  const matches = normalizeMatches(opts.matches, true).filter((m) => m.ts >= opts.event.fromMs && m.ts < opts.event.toMs)
  const buckets = enumerateBuckets(opts.granularity, opts.range, max)

  // Acumulados desde el inicio del rango visible; la racha considera también partidas previas.
  let cumGames = 0, cumWins = 0, cumK = 0, cumD = 0, cumA = 0
  let streak = 0, bestStreak = 0
  let i = 0
  const rangeStart = buckets[0]?.startMs ?? opts.range.fromMs
  while (i < matches.length && matches[i].ts < rangeStart) {
    streak = nextStreak(streak, matches[i])
    bestStreak = Math.max(bestStreak, streak)
    i++
  }

  const coveredUntil = Math.min(opts.nowMs, opts.lastSyncMs ?? Number.NEGATIVE_INFINITY, opts.event.toMs)

  return buckets.map((b) => {
    let games = 0, wins = 0, kills = 0, deaths = 0, assists = 0
    while (i < matches.length && matches[i].ts < b.endMs) {
      const m = matches[i]
      if (m.ts >= b.startMs && !m.ownRemake) {
        games++
        if (m.win) wins++
        kills += m.kills
        deaths += m.deaths
        assists += m.assists
      }
      streak = nextStreak(streak, m)
      bestStreak = Math.max(bestStreak, streak)
      i++
    }
    cumGames += games
    cumWins += wins
    cumK += kills
    cumD += deaths
    cumA += assists

    const outsideEvent = b.endMs <= opts.event.fromMs || b.startMs >= opts.event.toMs
    const notCovered = b.startMs >= coveredUntil
    const status: BucketStatus = games > 0 ? "played" : outsideEvent || notCovered ? "no_data" : "no_games"

    return {
      startMs: b.startMs,
      key: b.key,
      label: b.label,
      fullLabel: b.fullLabel,
      status,
      games,
      wins,
      losses: games - wins,
      kills,
      deaths,
      assists,
      winrate: games > 0 ? (wins / games) * 100 : null,
      kda: games > 0 ? calcKda({ kills, deaths, assists }) : null,
      cumGames,
      cumWins,
      cumWinrate: cumGames > 0 ? (cumWins / cumGames) * 100 : null,
      cumKda: cumGames > 0 ? calcKda({ kills: cumK, deaths: cumD, assists: cumA }) : null,
      streak,
      bestStreak,
    }
  })
}

export type PeriodPreset = "24h" | "7d" | "30d" | "event" | "date"

/**
 * Rango para un periodo. "event" = torneo completo hasta ahora; "date" = un día calendario
 * de Santiago (`date` en formato YYYY-MM-DD). Los rangos relativos terminan en `nowMs`.
 */
export function resolvePeriodRange(
  preset: PeriodPreset,
  nowMs: number,
  event: SeriesRange,
  date?: string,
): SeriesRange {
  switch (preset) {
    case "24h":
      return { fromMs: nowMs - DAY, toMs: nowMs }
    case "7d":
      return { fromMs: startOfEventDay(addDays(toEventDateString(new Date(nowMs)), -6)), toMs: nowMs }
    case "30d":
      return { fromMs: startOfEventDay(addDays(toEventDateString(new Date(nowMs)), -29)), toMs: nowMs }
    case "date": {
      const d = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : toEventDateString(new Date(nowMs))
      return { fromMs: startOfEventDay(d), toMs: startOfEventDay(addDays(d, 1)) }
    }
    case "event":
    default:
      return { fromMs: event.fromMs, toMs: Math.max(event.fromMs, Math.min(nowMs, event.toMs)) }
  }
}

/** Granularidad recomendada al cambiar de periodo (el usuario puede cambiarla). */
export function defaultGranularity(preset: PeriodPreset): Granularity {
  return preset === "24h" || preset === "date" ? "hour" : "day"
}
