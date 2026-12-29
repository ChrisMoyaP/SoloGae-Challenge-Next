import { describe, it, expect } from "vitest"
import { ANNOUNCED_DATES, OFFICIAL_EVENT_PERIOD } from "./edition"
import {
  formatEventRange, getEventLastInstant, getEventSnapshotDateRange, isWithinEvent, parseEventConfig, toEventDateString,
} from "./events"
import { tournamentDays } from "@/lib/activity"
import mockEvent from "../../mocks/data/event.json"

/** RF-115 — Periodo oficial: [vie 15-ene-2027 21:00, dom 14-feb-2027 21:00) hora de Chile, 30 días. */
const cfg = parseEventConfig({
  name: "SoloGae 2",
  start: OFFICIAL_EVENT_PERIOD.startIso,
  end: OFFICIAL_EVENT_PERIOD.endExclusiveIso,
})

describe("RF-115 — periodo oficial de SoloGae 2", () => {
  it("dura exactamente 30 días, de un viernes a un domingo", () => {
    expect((cfg.end.getTime() - cfg.start.getTime()) / 86_400_000).toBe(OFFICIAL_EVENT_PERIOD.days)
    expect(OFFICIAL_EVENT_PERIOD.days).toBe(30)
    const weekday = (d: Date) => d.toLocaleDateString("es-CL", { weekday: "long", timeZone: OFFICIAL_EVENT_PERIOD.timeZone })
    expect([weekday(cfg.start), weekday(cfg.end)]).toEqual(["viernes", "domingo"])
  })

  it("límites: el inicio pertenece, el 14-feb 20:59:59 pertenece y las 21:00 no", () => {
    const start = Date.parse("2027-01-15T21:00:00-03:00")
    expect(isWithinEvent(start - 1, cfg)).toBe(false)
    expect(isWithinEvent(start, cfg)).toBe(true)
    expect(isWithinEvent(Date.parse("2027-02-14T20:59:59-03:00"), cfg)).toBe(true)
    expect(isWithinEvent(Date.parse("2027-02-14T21:00:00-03:00"), cfg)).toBe(false)
  })

  it("el último día es el 14 de febrero y El Constante cuenta 31 fechas", () => {
    expect(toEventDateString(getEventLastInstant(cfg))).toBe(OFFICIAL_EVENT_PERIOD.lastDay)
    expect(OFFICIAL_EVENT_PERIOD.lastDay).toBe(ANNOUNCED_DATES.end)
    expect(formatEventRange(cfg)).toBe("15 ene. 2027, 21:00 h – 14 feb. 2027, 21:00 h")
    expect(tournamentDays(cfg)).toHaveLength(31)
    expect(getEventSnapshotDateRange(cfg)).toEqual({ from: "2027-01-15", to: "2027-02-14" })
  })

  it("la simulación usa el mismo periodo oficial (datos ficticios independientes)", () => {
    expect(mockEvent.start).toBe(OFFICIAL_EVENT_PERIOD.startIso)
    expect(mockEvent.end).toBe(OFFICIAL_EVENT_PERIOD.endExclusiveIso)
    expect(mockEvent.days).toBe(31)
  })
})
