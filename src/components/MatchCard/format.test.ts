import { describe, expect, it } from "vitest"
import { UNKNOWN, barPercent, csTotal, formatCount, formatDamage, formatPosition, formatScore, perMinute } from "./format"

describe("formato de la tarjeta de partida", () => {
  it("distingue desconocido de cero", () => {
    expect(formatCount(null)).toBe(UNKNOWN)
    expect(formatCount(0)).toBe("0")
    expect(formatDamage(null)).toBe(UNKNOWN)
    expect(formatDamage(0)).toBe("0")
    expect(formatDamage(23931, true)).toBe("≈ 23.931")
  })

  it("nota con un decimal y posición ordinal", () => {
    expect([formatScore(null), formatPosition(null)]).toEqual([UNKNOWN, UNKNOWN])
    expect([formatScore(8.3), formatPosition(3)]).toEqual(["8.3", "3.º"])
  })

  it("barra solo con referencia válida", () => {
    expect(barPercent(5000, null)).toBeNull()
    expect(barPercent(null, 5000)).toBeNull()
    expect(barPercent(5000, 0)).toBeNull()
    expect(barPercent(0, 5000)).toBe(0)
    expect(barPercent(2500, 5000)).toBe(50)
  })

  it("CS con y sin monstruos neutrales", () => {
    expect(csTotal({ totalMinionsKilled: 30, neutralMinionsKilled: 150 })).toBe(180)
    expect(csTotal({ totalMinionsKilled: 30, neutralMinionsKilled: null })).toBeNull()
    expect(perMinute(180, 1800)).toBe("6.0")
    expect(perMinute(null, 1800)).toBe(UNKNOWN)
    expect(perMinute(180, 0)).toBe(UNKNOWN)
  })
})
