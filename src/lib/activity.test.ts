import { describe, it, expect, beforeEach } from "vitest"
import { parseEventConfig } from "@/constants/events"
import {
  buildActivityCalendar,
  constantSummary,
  dailyGameCounts,
  eventDayKey,
  gamesInLastWeek,
  lastWeekWindow,
  tournamentDays,
} from "./activity"
import { validTournamentMatches } from "./matchRules"
import { chileTs, match, resetMatchSeq, sequence, TEST_EVENT } from "../../tests/fixtures/scenario"

const valid = (ms: Parameters<typeof validTournamentMatches>[0]) =>
  validTournamentMatches(ms, { fromMs: TEST_EVENT.start.getTime(), toMs: TEST_EVENT.end.getTime() })

describe("actividad diaria (RF-72)", () => {
  beforeEach(() => resetMatchSeq())

  it("días del torneo en hora de Chile (fin exclusivo)", () => {
    const days = tournamentDays(TEST_EVENT)
    expect(days[0]).toBe("2026-11-23")
    expect(days.at(-1)).toBe("2026-11-30")
    expect(days).toHaveLength(8)
  })

  it("partidas próximas a medianoche se agrupan por el día de Chile, no UTC", () => {
    expect(eventDayKey(chileTs("2026-11-24T23:59"))).toBe("2026-11-24") // 02:59 UTC del 25
    expect(eventDayKey(chileTs("2026-11-25T00:01"))).toBe("2026-11-25")
  })

  it("0, 1, 2 partidas = 0 puntos; 3, 4, 10, 20 = 1 punto por día; derrotas también cuentan", () => {
    const ms = valid([
      ...sequence("W", "2026-11-23T10:00"), // 1
      ...sequence("WL", "2026-11-24T10:00"), // 2
      ...sequence("LLL", "2026-11-25T10:00"), // 3 (solo derrotas)
      ...sequence("WLWL", "2026-11-26T10:00"), // 4
      ...sequence("WLWLWLWLWL", "2026-11-27T08:00", { everyMin: 30 }), // 10
      ...sequence("WLWLWLWLWLWLWLWLWLWL", "2026-11-28T08:00", { everyMin: 25 }), // 20
    ])
    const counts = dailyGameCounts(ms)
    expect([...counts.values()]).toEqual([1, 2, 3, 4, 10, 20])
    const s = constantSummary(ms, TEST_EVENT, chileTs("2026-12-02T10:00"))
    expect(s.qualifiedDays).toBe(4)
  })

  it("remakes y duplicados no cuentan para el día", () => {
    const two = sequence("WW", "2026-11-24T10:00")
    const ms = valid([...two, two[0], match({ at: "2026-11-24T15:00", win: false, duration: 180 })])
    expect(dailyGameCounts(ms).get("2026-11-24")).toBe(2)
  })

  it("partidas recuperadas retroactivamente reconstruyen el día correcto", () => {
    const today = chileTs("2026-11-27T12:00")
    const before = valid(sequence("WW", "2026-11-24T10:00"))
    // Día 5: la sincronización recupera la tercera partida del día 2.
    const after = valid([...before, match({ at: "2026-11-24T22:00", win: false })])
    expect(constantSummary(before, TEST_EVENT, today).qualifiedDays).toBe(0)
    expect(constantSummary(after, TEST_EVENT, today).qualifiedDays).toBe(1)
  })

  it("resumen: transcurridos (incluye hoy), restantes, % y faltantes del día en curso", () => {
    const now = chileTs("2026-11-25T18:00")
    const ms = valid([...sequence("WWW", "2026-11-23T10:00"), ...sequence("W", "2026-11-25T10:00")])
    const s = constantSummary(ms, TEST_EVENT, now)
    expect(s).toMatchObject({ qualifiedDays: 1, elapsedDays: 3, remainingDays: 5, totalDays: 8, todayGames: 1, todayMissing: 2 })
    expect(s.percent).toBeCloseTo(100 / 3)
    // Antes del torneo y después del cierre.
    expect(constantSummary([], TEST_EVENT, chileTs("2026-11-20T10:00"))).toMatchObject({ elapsedDays: 0, percent: null, todayMissing: 0 })
    expect(constantSummary([], TEST_EVENT, chileTs("2026-12-05T10:00"))).toMatchObject({ elapsedDays: 8, remainingDays: 0, todayMissing: 0 })
  })

  it("calendario: cumplido, parcial, sin partidas, en curso, sin información y futuro", () => {
    const now = chileTs("2026-11-27T12:00")
    const lastSync = chileTs("2026-11-25T06:00")
    const ms = valid([...sequence("WWW", "2026-11-23T10:00"), ...sequence("L", "2026-11-24T10:00")])
    const cal = buildActivityCalendar(ms, TEST_EVENT, now, lastSync)
    const byDate = Object.fromEntries(cal.map((d) => [d.date, d.status]))
    expect(byDate).toMatchObject({
      "2026-11-23": "met",
      "2026-11-24": "partial",
      "2026-11-25": "unknown", // la sincronización no cubre el día completo
      "2026-11-26": "unknown",
      "2026-11-27": "in_progress",
      "2026-11-28": "future",
      "2026-11-30": "future",
    })
    expect(cal.find((d) => d.isToday)?.date).toBe("2026-11-27")
    // Con la sincronización al día, el 25 y 26 sin partidas se conocen: "none" (gris).
    const synced = buildActivityCalendar(ms, TEST_EVENT, now, now)
    expect(synced.find((d) => d.date === "2026-11-25")?.status).toBe("none")
    // Los días futuros nunca son incumplidos.
    expect(synced.filter((d) => d.date > "2026-11-27").every((d) => d.status === "future")).toBe(true)
  })

  it("días de 23 y 25 horas (cambio de horario en Chile)", () => {
    // Chile pasa a horario de verano el 6-sep-2026 (día de 23 h) y vuelve el 5-abr-2026 (25 h).
    const cfg = parseEventConfig({ name: "DST", start: "2026-09-05T00:00:00-04:00", end: "2026-09-08T00:00:00-03:00" })
    expect(tournamentDays(cfg)).toEqual(["2026-09-05", "2026-09-06", "2026-09-07"])
    const t = Date.parse("2026-09-06T23:30:00-03:00")
    expect(eventDayKey(t)).toBe("2026-09-06")
  })
})

describe("última semana del torneo (RF-70)", () => {
  beforeEach(() => resetMatchSeq())

  it("ventana [fin − 7 días, fin) y conteo hasta ahora", () => {
    const w = lastWeekWindow(TEST_EVENT)
    expect(w.toMs - w.fromMs).toBe(7 * 86_400_000)
    const ms = valid([...sequence("WW", "2026-11-23T10:00"), ...sequence("WLWLW", "2026-11-28T10:00")])
    expect(gamesInLastWeek(ms, TEST_EVENT, chileTs("2026-12-03T00:00"))).toBe(5)
    expect(gamesInLastWeek(ms, TEST_EVENT, chileTs("2026-11-28T11:00"))).toBe(2) // aún en curso
  })
})
