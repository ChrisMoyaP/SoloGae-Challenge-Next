import { describe, it, expect } from "vitest"
import { ANNOUNCED_DATES, OFFICIAL_EVENT_PERIOD } from "./edition"
import {
  formatEventRange, getEventLastInstant, getEventSnapshotDateRange, isWithinEvent, parseEventConfig, toEventDateString,
} from "./events"
import mockEvent from "../../mocks/data/event.json"

/** RF-115 — Periodo oficial: [15-ene-2027 00:00, 16-feb-2027 00:00) hora de Chile, 32 días. */
const cfg = parseEventConfig({
  name: "SoloGae 2",
  start: OFFICIAL_EVENT_PERIOD.startIso,
  end: OFFICIAL_EVENT_PERIOD.endExclusiveIso,
})

describe("RF-115 — periodo oficial de SoloGae 2", () => {
  it("dura exactamente 32 días calendario", () => {
    expect((cfg.end.getTime() - cfg.start.getTime()) / 86_400_000).toBe(OFFICIAL_EVENT_PERIOD.days)
    expect(OFFICIAL_EVENT_PERIOD.days).toBe(32)
  })

  it("límites: el inicio pertenece, el 15-feb 23:59:59 pertenece y el 16-feb 00:00 no", () => {
    const start = Date.parse("2027-01-15T00:00:00-03:00")
    expect(isWithinEvent(start - 1, cfg)).toBe(false)
    expect(isWithinEvent(start, cfg)).toBe(true)
    expect(isWithinEvent(Date.parse("2027-02-15T23:59:59-03:00"), cfg)).toBe(true)
    expect(isWithinEvent(Date.parse("2027-02-16T00:00:00-03:00"), cfg)).toBe(false)
  })

  it("el último día mostrado es el 15 de febrero (nunca el 16)", () => {
    expect(toEventDateString(getEventLastInstant(cfg))).toBe(OFFICIAL_EVENT_PERIOD.lastDay)
    expect(OFFICIAL_EVENT_PERIOD.lastDay).toBe(ANNOUNCED_DATES.end)
    expect(formatEventRange(cfg)).toMatch(/15 feb.* 2027, 23:59 h$/)
    expect(formatEventRange(cfg)).not.toMatch(/16 feb/)
    expect(getEventSnapshotDateRange(cfg)).toEqual({ from: "2027-01-15", to: "2027-02-15" })
  })

  it("la simulación usa el mismo periodo oficial (datos ficticios independientes)", () => {
    expect(mockEvent.start).toBe(OFFICIAL_EVENT_PERIOD.startIso)
    expect(mockEvent.end).toBe(OFFICIAL_EVENT_PERIOD.endExclusiveIso)
    expect(mockEvent.days).toBe(32)
  })
})
