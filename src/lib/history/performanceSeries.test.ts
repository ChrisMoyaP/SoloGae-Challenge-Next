import { describe, expect, it } from "vitest"
import {
  addDays,
  buildPerformanceSeries,
  defaultGranularity,
  normalizeMatches,
  resolvePeriodRange,
  startOfEventDay,
  type HistoryMatch,
} from "./performanceSeries"

// Santiago en diciembre = UTC-3 (horario de verano).
const at = (iso: string) => new Date(iso).getTime()
const EVENT = { fromMs: at("2026-11-23T00:00:00-03:00"), toMs: at("2026-12-31T00:00:00-03:00") }

let n = 0
function match(iso: string, win: boolean, k = 5, d = 2, a = 6): HistoryMatch {
  return { matchId: `LA2_${++n}`, ts: at(iso), win, kills: k, deaths: d, assists: a }
}

describe("RF-58 — reconstrucción retroactiva del histórico", () => {
  // Escenario obligatorio: partidas del 1 al 5 de diciembre.
  // 1) Snapshot el día 1 (solo afecta LP: no interviene aquí). 2) Sin sincronización días 2–4.
  // 3) Sincronización el día 5 que recupera todas las partidas faltantes.
  const day1 = [match("2026-12-01T10:00:00-03:00", true), match("2026-12-01T22:30:00-03:00", false)]
  const day2 = [match("2026-12-02T15:00:00-03:00", true)]
  const day3 = [match("2026-12-03T01:00:00-03:00", true), match("2026-12-03T23:59:00-03:00", true)]
  // Día 4: sin partidas (día cubierto por la sincronización del día 5).
  const day5 = [match("2026-12-05T09:00:00-03:00", false), match("2026-12-05T11:00:00-03:00", true)]
  const syncedOnDay5 = [...day5, ...day3, ...day1, ...day2] // llegan desordenadas
  const lastSyncMs = at("2026-12-05T20:00:00-03:00")
  const nowMs = at("2026-12-05T21:00:00-03:00")
  const range = { fromMs: at("2026-12-01T00:00:00-03:00"), toMs: nowMs }

  const series = buildPerformanceSeries({ matches: syncedOnDay5, granularity: "day", range, event: EVENT, nowMs, lastSyncMs })

  it("distribuye las partidas en sus fechas reales (no en la fecha de importación)", () => {
    expect(series.map((b) => b.key)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"])
    expect(series.map((b) => b.games)).toEqual([2, 1, 2, 0, 2])
    expect(series.map((b) => b.wins)).toEqual([1, 1, 2, 0, 1])
  })

  it("diferencia días sin partidas de días sin información", () => {
    expect(series.map((b) => b.status)).toEqual(["played", "played", "played", "no_games", "played"])
    const future = buildPerformanceSeries({
      matches: syncedOnDay5, granularity: "day",
      range: { fromMs: range.fromMs, toMs: at("2026-12-08T00:00:00-03:00") }, event: EVENT, nowMs, lastSyncMs,
    })
    expect(future.slice(5).every((b) => b.status === "no_data")).toBe(true)
  })

  it("días posteriores a la última sincronización quedan sin información", () => {
    const s = buildPerformanceSeries({ matches: day1, granularity: "day", range, event: EVENT, nowMs, lastSyncMs: at("2026-12-01T23:00:00-03:00") })
    expect(s.map((b) => b.status)).toEqual(["played", "no_data", "no_data", "no_data", "no_data"])
    const never = buildPerformanceSeries({ matches: [], granularity: "day", range, event: EVENT, nowMs, lastSyncMs: null })
    expect(never.every((b) => b.status === "no_data")).toBe(true)
  })

  it("métricas del intervalo vs. acumuladas, sin promediar porcentajes", () => {
    expect(series.map((b) => b.winrate)).toEqual([50, 100, 100, null, 50])
    expect(series.map((b) => b.cumGames)).toEqual([2, 3, 5, 5, 7])
    expect(series[4].cumWinrate).toBeCloseTo((5 / 7) * 100)
    // KDA acumulado sobre totales: (7×5 + 7×6) / (7×2) = 5.5
    expect(series[4].cumKda).toBeCloseTo(5.5)
  })

  it("rachas en orden cronológico real", () => {
    // V, D, V, V, V, D, V → mejor racha 3 (días 2–3)
    expect(series.map((b) => b.bestStreak)).toEqual([1, 1, 3, 3, 3])
    expect(series[4].streak).toBe(1)
  })

  it("repetir la sincronización no duplica estadísticas", () => {
    const again = buildPerformanceSeries({ matches: [...syncedOnDay5, ...syncedOnDay5.map((m) => ({ ...m }))], granularity: "day", range, event: EVENT, nowMs, lastSyncMs })
    expect(again).toEqual(series)
    expect(normalizeMatches([...day1, ...day1])).toHaveLength(2)
  })

  it("ignora partidas fuera del periodo del torneo", () => {
    const s = buildPerformanceSeries({
      matches: [match("2026-11-22T23:59:00-03:00", true), ...day1], granularity: "day",
      range: { fromMs: at("2026-11-22T00:00:00-03:00"), toMs: at("2026-12-02T00:00:00-03:00") }, event: EVENT, nowMs, lastSyncMs,
    })
    expect(s[0]).toMatchObject({ key: "2026-11-22", games: 0, status: "no_data" })
    expect(s.reduce((acc, b) => acc + b.games, 0)).toBe(2)
  })
})

describe("racha y AFK en el histórico", () => {
  const nowMs = at("2026-12-05T21:00:00-03:00")
  const range = { fromMs: at("2026-12-01T00:00:00-03:00"), toMs: nowMs }
  it("el remake propio corta la racha sin contar como partida; la derrota por AFK de un compañero no la corta", () => {
    const [a, b, c, d] = [10, 11, 12, 13].map((h) => match(`2026-12-03T${h}:00:00-03:00`, true))
    const last = (matches: HistoryMatch[]) => buildPerformanceSeries({ matches, granularity: "day", range, event: EVENT, nowMs, lastSyncMs: nowMs }).find((x) => x.key === "2026-12-03")!
    expect(last([a, b, { ...c, duration: 86, ownRemake: true }, d])).toMatchObject({ games: 3, wins: 3, streak: 1, bestStreak: 2 })
    expect(last([a, b, { ...c, win: false, excusedLoss: true }, d])).toMatchObject({ games: 4, wins: 3, streak: 3, bestStreak: 3 })
  })
})

describe("RF-59 — granularidad horaria y zona horaria", () => {
  it("asigna partidas cercanas a medianoche al día de Santiago, no al de UTC", () => {
    // 23:30 Santiago del 3-dic = 02:30 UTC del 4-dic.
    const m = [match("2026-12-03T23:30:00-03:00", true), match("2026-12-04T00:10:00-03:00", false)]
    const nowMs = at("2026-12-05T00:00:00-03:00")
    const s = buildPerformanceSeries({
      matches: m, granularity: "day", range: { fromMs: at("2026-12-03T00:00:00-03:00"), toMs: nowMs }, event: EVENT, nowMs, lastSyncMs: nowMs,
    })
    expect(s.map((b) => [b.key, b.games])).toEqual([["2026-12-03", 1], ["2026-12-04", 1]])
  })

  it("serie horaria de un día específico: 24 horas, con horas vacías", () => {
    const nowMs = at("2026-12-06T12:00:00-03:00")
    const m = [match("2026-12-03T14:05:00-03:00", true), match("2026-12-03T14:50:00-03:00", true), match("2026-12-03T20:00:00-03:00", false)]
    const range = resolvePeriodRange("date", nowMs, EVENT, "2026-12-03")
    const s = buildPerformanceSeries({ matches: m, granularity: "hour", range, event: EVENT, nowMs, lastSyncMs: nowMs })
    expect(s).toHaveLength(24)
    expect(s[0].label).toBe("00:00")
    expect(s[14]).toMatchObject({ label: "14:00", games: 2, wins: 2, status: "played" })
    expect(s[15].status).toBe("no_games")
    expect(s[20]).toMatchObject({ games: 1, losses: 1 })
    expect(s[14].fullLabel).toBe("3 dic 2026, 14:00–14:59")
  })

  it("cambio de horario de verano en Chile: el día de inicio del horario tiene 23 horas", () => {
    // 2026-09-06: a las 00:00 los relojes pasan a 01:00 (UTC-4 → UTC-3).
    const ev = { fromMs: at("2026-09-01T00:00:00-04:00"), toMs: at("2026-09-30T00:00:00-03:00") }
    const start = startOfEventDay("2026-09-06")
    expect(new Date(start).toISOString()).toBe("2026-09-06T04:00:00.000Z") // 01:00 local (UTC-3)
    const range = resolvePeriodRange("date", at("2026-09-20T00:00:00-03:00"), ev, "2026-09-06")
    const s = buildPerformanceSeries({ matches: [], granularity: "hour", range, event: ev, nowMs: at("2026-09-20T00:00:00-03:00"), lastSyncMs: null })
    expect(s).toHaveLength(23)
    expect(s[0].label).toBe("01:00")
  })

  it("fin del horario de verano: el día tiene 25 horas y la hora 23 se repite", () => {
    // 2026-04-04 24:00 (UTC-3) → 2026-04-04 23:00 (UTC-4).
    const ev = { fromMs: at("2026-04-01T00:00:00-03:00"), toMs: at("2026-04-30T00:00:00-04:00") }
    const range = resolvePeriodRange("date", at("2026-04-20T00:00:00-04:00"), ev, "2026-04-04")
    const s = buildPerformanceSeries({ matches: [], granularity: "hour", range, event: ev, nowMs: at("2026-04-20T00:00:00-04:00"), lastSyncMs: null })
    expect(s).toHaveLength(25)
    expect(s.filter((b) => b.label === "23:00")).toHaveLength(2)
  })

  it("muchas partidas: agregación correcta y tope de intervalos", () => {
    const many: HistoryMatch[] = []
    for (let i = 0; i < 3000; i++) {
      many.push({ matchId: `LA2_${100000 + i}`, ts: EVENT.fromMs + i * 17 * 60_000, win: i % 3 !== 0, kills: 4, deaths: 3, assists: 7 })
    }
    const nowMs = EVENT.toMs
    const daily = buildPerformanceSeries({ matches: many, granularity: "day", range: { fromMs: EVENT.fromMs, toMs: nowMs }, event: EVENT, nowMs, lastSyncMs: nowMs })
    expect(daily.reduce((acc, b) => acc + b.games, 0)).toBe(3000)
    expect(daily[daily.length - 1].cumGames).toBe(3000)
    const hourlyCapped = buildPerformanceSeries({ matches: many, granularity: "hour", range: { fromMs: EVENT.fromMs, toMs: nowMs }, event: EVENT, nowMs, lastSyncMs: nowMs, maxBuckets: 200 })
    expect(hourlyCapped).toHaveLength(200)
  })

  it("periodos predefinidos", () => {
    const nowMs = at("2026-12-10T15:00:00-03:00")
    expect(resolvePeriodRange("24h", nowMs, EVENT)).toEqual({ fromMs: nowMs - 86_400_000, toMs: nowMs })
    expect(resolvePeriodRange("7d", nowMs, EVENT).fromMs).toBe(at("2026-12-04T00:00:00-03:00"))
    expect(resolvePeriodRange("30d", nowMs, EVENT).fromMs).toBe(at("2026-11-11T00:00:00-03:00"))
    expect(resolvePeriodRange("event", nowMs, EVENT)).toEqual({ fromMs: EVENT.fromMs, toMs: nowMs })
    expect(resolvePeriodRange("event", EVENT.toMs + 1e9, EVENT).toMs).toBe(EVENT.toMs)
    expect(defaultGranularity("date")).toBe("hour")
    expect(defaultGranularity("7d")).toBe("day")
  })

  it("utilidades de calendario", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28")
  })
})
