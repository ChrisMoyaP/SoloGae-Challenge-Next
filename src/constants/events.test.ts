import { describe, it, expect, vi, afterEach } from "vitest"
import {
  addCalendarDays,
  getPredictionSnapshotWindow,
  EventConfigError,
  eventCacheKey,
  formatCalendarDayMonth,
  formatEventDate,
  formatEventDayMonth,
  formatEventShortDateTime,
  formatEventTime,
  formatEventDateTime,
  formatEventRange,
  formatCalendarLongDate,
  formatEventLongDateTime,
  getEventConfig,
  getEventLastInstant,
  getEventPhase,
  getEventSnapshotDateRange,
  isWithinEvent,
  parseEventConfig,
  parseEventDate,
  toEventDateString,
} from "./events"

const NOV = {
  name: "SoloGae 2",
  start: "2026-11-23T00:00:00-03:00",
  end: "2026-12-01T00:00:00-03:00",
}

describe("parseEventDate", () => {
  it("acepta ISO con offset explícito y con Z", () => {
    expect(parseEventDate("2026-11-23T00:00:00-03:00", "X").toISOString()).toBe("2026-11-23T03:00:00.000Z")
    expect(parseEventDate("2026-11-23T03:00:00Z", "X").toISOString()).toBe("2026-11-23T03:00:00.000Z")
    expect(parseEventDate(" 2026-11-23T03:00:00.500+00:00 ", "X").toISOString()).toBe("2026-11-23T03:00:00.500Z")
  })

  it.each([
    [undefined, /Falta la variable X/],
    ["", /Falta la variable X/],
    ["2026-11-23", /offset explícito/],
    ["2026-11-23T00:00:00", /offset explícito/],
    ["23/11/2026 00:00", /offset explícito/],
    ["2026-02-30T00:00:00-03:00", /no es una fecha válida/],
    ["2026-13-01T00:00:00-03:00", /no es una fecha válida/],
    ["2026-11-23T24:00:00-03:00", /no es una fecha válida/],
    ["2026-11-23T00:00:00-15:00", /no es una fecha válida/],
  ])("rechaza %s", (value, message) => {
    expect(() => parseEventDate(value, "X")).toThrow(message)
    expect(() => parseEventDate(value, "X")).toThrow(EventConfigError)
  })
})

describe("parseEventConfig", () => {
  it("construye la configuración del periodo de noviembre", () => {
    const cfg = parseEventConfig(NOV)
    expect(cfg.name).toBe("SoloGae 2")
    expect(cfg.startIso).toBe("2026-11-23T03:00:00.000Z")
    expect(cfg.endIso).toBe("2026-12-01T03:00:00.000Z")
    expect(cfg.periodKey).toBe(`sologae-2:${cfg.start.getTime()}:${cfg.end.getTime()}`)
  })

  it("exige nombre", () => {
    expect(() => parseEventConfig({ ...NOV, name: "  " })).toThrow(/NEXT_PUBLIC_EVENT_NAME/)
  })

  it("exige END > START", () => {
    expect(() => parseEventConfig({ ...NOV, end: NOV.start })).toThrow(/debe ser posterior/)
    expect(() => parseEventConfig({ ...NOV, start: NOV.end, end: NOV.start })).toThrow(/debe ser posterior/)
  })

  it("periodKey cambia si cambian las fechas (enero)", () => {
    const jan = parseEventConfig({ name: "SoloGae 2", start: "2027-01-01T00:00:00-03:00", end: "2027-02-01T00:00:00-03:00" })
    expect(jan.periodKey).not.toBe(parseEventConfig(NOV).periodKey)
  })
})

describe("getEventConfig (variables de entorno)", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("lee las variables NEXT_PUBLIC_*", () => {
    vi.stubEnv("NEXT_PUBLIC_EVENT_NAME", "SoloGae 2")
    vi.stubEnv("NEXT_PUBLIC_EVENT_START", "2027-01-01T00:00:00-03:00")
    vi.stubEnv("NEXT_PUBLIC_EVENT_END", "2027-02-01T00:00:00-03:00")
    const cfg = getEventConfig()
    expect(cfg.startIso).toBe("2027-01-01T03:00:00.000Z")
    expect(eventCacheKey("api:x", cfg)).toBe(`api:x:${cfg.periodKey}`)
  })

  it("falla explícitamente si falta una fecha (sin fallback)", () => {
    vi.stubEnv("NEXT_PUBLIC_EVENT_START", "")
    expect(() => getEventConfig()).toThrow(/Falta la variable NEXT_PUBLIC_EVENT_START/)
  })

  it("falla si la fecha es inválida", () => {
    vi.stubEnv("NEXT_PUBLIC_EVENT_END", "mañana")
    expect(() => getEventConfig()).toThrow(EventConfigError)
  })
})

describe("ventana [start, end)", () => {
  const cfg = parseEventConfig(NOV)
  const start = cfg.start.getTime()
  const end = cfg.end.getTime()

  it("antes del inicio", () => {
    expect(isWithinEvent(start - 1, cfg)).toBe(false)
    expect(getEventPhase(start - 1, cfg)).toBe("before")
  })

  it("inicio inclusivo", () => {
    expect(isWithinEvent(start, cfg)).toBe(true)
    expect(getEventPhase(new Date(start), cfg)).toBe("active")
  })

  it("dentro", () => {
    expect(isWithinEvent(Date.parse("2026-11-27T15:00:00-03:00"), cfg)).toBe(true)
  })

  it("último milisegundo incluido, fin exclusivo", () => {
    expect(isWithinEvent(end - 1, cfg)).toBe(true)
    expect(isWithinEvent(end, cfg)).toBe(false)
    expect(getEventPhase(end, cfg)).toBe("finished")
  })

  it("después del fin", () => {
    expect(isWithinEvent(end + 60_000, cfg)).toBe(false)
    expect(getEventPhase(end + 60_000, cfg)).toBe("finished")
  })
})

describe("formato en America/Santiago", () => {
  const cfg = parseEventConfig(NOV)

  it("muestra el término como 30 nov. 23:59:59 y no como 1 dic.", () => {
    expect(formatEventDateTime(getEventLastInstant(cfg))).toBe("30 nov. 2026 23:59:59")
    // RF-111: el rango visible omite los segundos (el último instante incluido sigue siendo 23:59:59).
    expect(formatEventRange(cfg)).toBe("23 nov. 2026 – 30 nov. 2026, 23:59 h")
  })

  it("no depende de la zona horaria del proceso (instante UTC de madrugada)", () => {
    // 2026-11-23T02:30Z es todavía 22 nov. en Santiago (UTC-3 en verano)
    const d = new Date("2026-11-23T02:30:00Z")
    expect(toEventDateString(d)).toBe("2026-11-22")
    expect(formatEventDate(d)).toBe("22 nov. 2026")
    expect(toEventDateString(new Date("2026-11-23T03:00:00Z"))).toBe("2026-11-23")
  })

  it("rango de fechas de snapshots del periodo", () => {
    expect(getEventSnapshotDateRange(cfg)).toEqual({ from: "2026-11-23", to: "2026-11-30" })
    const jan = parseEventConfig({ name: "SoloGae 2", start: "2027-01-01T00:00:00-03:00", end: "2027-02-01T00:00:00-03:00" })
    expect(getEventSnapshotDateRange(jan)).toEqual({ from: "2027-01-01", to: "2027-01-31" })
    expect(formatEventRange(jan)).toBe("1 ene. 2027 – 31 ene. 2027, 23:59 h")
  })
})

describe("RF-83 — formato de fechas en America/Santiago", () => {
  it("medianoche: 02:59Z y 03:00Z caen en días distintos en verano (UTC−3)", () => {
    expect(formatEventShortDateTime(Date.parse("2026-11-24T02:59:00Z"))).toBe("23 nov., 23:59")
    expect(formatEventShortDateTime(Date.parse("2026-11-24T03:00:00Z"))).toBe("24 nov., 00:00")
  })

  it("horario de invierno (UTC−4) y cambio de horario sin depender de la zona del proceso", () => {
    expect(formatEventShortDateTime(Date.parse("2026-07-15T03:30:00Z"))).toBe("14 jul., 23:30")
    expect(formatEventTime(Date.parse("2026-07-15T04:00:00Z"))).toBe("00:00")
    expect(formatEventDayMonth(new Date("2027-02-15T02:00:00Z"))).toBe("14 feb.")
  })

  it("fecha calendario (snapshot_date) sin conversión de zona", () => {
    expect(formatCalendarDayMonth("2027-01-15")).toBe("15 ene.")
    expect(formatCalendarDayMonth("2026-12-01")).toBe("1 dic.")
    expect(formatCalendarDayMonth("x")).toBe("x")
  })
})

describe("RF-80 — ventana de 7 días de la predicción", () => {
  // 23-nov 00:00 → 1-dic 00:00 (Chile): días del periodo 23..30 de noviembre (8 días).
  const cfg = parseEventConfig({ name: "T", start: "2026-11-23T00:00:00-03:00", end: "2026-12-01T00:00:00-03:00" })
  const days = (w: { from: string; to: string }) =>
    w.from > w.to ? 0 : Math.round((Date.parse(w.to) - Date.parse(w.from)) / 86_400_000) + 1

  it("exactamente 7 días incluyendo hoy (no 8)", () => {
    const w = getPredictionSnapshotWindow("2026-11-30", cfg)
    expect(w).toEqual({ from: "2026-11-24", to: "2026-11-30" })
    expect(days(w)).toBe(7)
    // La ventana anterior (hoy − 7 .. hoy) abarcaba 8 días.
    expect(days({ from: addCalendarDays("2026-11-30", -7), to: "2026-11-30" })).toBe(8)
  })

  it("al comienzo se recorta al inicio del torneo; terminado, usa los últimos 7 días del periodo", () => {
    expect(getPredictionSnapshotWindow("2026-11-25", cfg)).toEqual({ from: "2026-11-23", to: "2026-11-25" })
    expect(getPredictionSnapshotWindow("2026-12-07", cfg)).toEqual({ from: "2026-11-24", to: "2026-11-30" })
    expect(days(getPredictionSnapshotWindow("2026-11-20", cfg))).toBe(0)
  })

  it("aritmética de calendario estable con cambio de mes y de año", () => {
    expect(addCalendarDays("2027-01-03", -6)).toBe("2026-12-28")
    expect(addCalendarDays("2024-03-01", -1)).toBe("2024-02-29")
  })
})

describe("RF-111 — fechas legibles sin segundos", () => {
  it("formatCalendarLongDate escribe el mes completo sin convertir zonas", () => {
    expect(formatCalendarLongDate("2027-01-15")).toBe("15 de enero de 2027")
    expect(formatCalendarLongDate("2027-02-15")).toBe("15 de febrero de 2027")
    expect(formatCalendarLongDate("no-fecha")).toBe("no-fecha")
  })

  it("formatEventLongDateTime usa la hora de Chile y omite los segundos", () => {
    // 2027-02-16T02:59:59Z = 15 feb 23:59:59 en Chile (UTC-3, horario de verano).
    expect(formatEventLongDateTime(new Date("2027-02-16T02:59:59Z"))).toBe("15 de febrero de 2027, 23:59 h")
    expect(formatEventLongDateTime(Date.UTC(2027, 0, 15, 3, 0, 0))).toBe("15 de enero de 2027, 00:00 h")
  })
})
