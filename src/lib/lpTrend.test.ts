import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/db", () => ({ default: vi.fn() }))

import { calcRankValue } from "@/utils/calcRankValue"
import { computeLpTrend } from "./lpTrend"

const NOW = Date.parse("2027-01-20T12:00:00-03:00")
const H = 3_600_000
type RankTuple = readonly [tier: string, rank: string, lp: number]
const at = (tier: string, rank: string, lp: number, hoursAgo: number) => ({ rankValue: calcRankValue(tier, rank, lp), atMs: NOW - hoursAgo * H })

describe("RF-01 tendencia de LP en 24 h", () => {
  it.each<[string, RankTuple, RankTuple, number]>([
    ["misma división", ["GOLD", "I", 10], ["GOLD", "I", 45], 35],
    ["ascenso de división", ["GOLD", "II", 80], ["GOLD", "I", 15], 35],
    ["ascenso de liga", ["GOLD", "I", 90], ["PLATINUM", "IV", 5], 15],
    ["descenso de liga", ["PLATINUM", "IV", 5], ["GOLD", "I", 75], -30],
    ["ascenso a Maestro", ["DIAMOND", "I", 95], ["MASTER", "I", 20], 25],
    ["Gran Maestro a Aspirante", ["GRANDMASTER", "I", 500], ["CHALLENGER", "I", 540], 40],
  ])("%s", (_n, before, after, delta) => {
    expect(computeLpTrend(at(...before, 1), at(...before, 24), NOW)?.delta).toBe(0)
    expect(computeLpTrend(at(...after, 1), at(...before, 24), NOW)).toEqual({ delta, sinceIso: new Date(NOW - 24 * H).toISOString() })
  })

  it("sin datos suficientes devuelve null (nunca 0)", () => {
    const now = at("GOLD", "I", 10, 1)
    expect(computeLpTrend(null, at("GOLD", "I", 10, 24), NOW)).toBeNull()
    expect(computeLpTrend(now, undefined, NOW)).toBeNull()
    // Misma lectura reutilizada en varias franjas: no es una variación de 0 LP comprobada.
    expect(computeLpTrend(now, { ...now }, NOW)).toBeNull()
    // Lectura "actual" de hace más de 24 h o sin fecha.
    expect(computeLpTrend(at("GOLD", "I", 10, 25), at("GOLD", "I", 0, 28), NOW)).toBeNull()
    expect(computeLpTrend({ rankValue: 1, atMs: NaN }, at("GOLD", "I", 0, 24), NOW)).toBeNull()
  })
})
