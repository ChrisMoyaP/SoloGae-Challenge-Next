import { describe, expect, it } from "vitest"
import { computePrizeDistribution, resolvePoolParticipants } from "./prizePool"
import type { PrizeCategory } from "@/constants/prizes"

const FEE = 15_000

function amounts(participants: number, entryFee = FEE) {
  const d = computePrizeDistribution({ participants, entryFee })
  return { d, by: Object.fromEntries(d.prizes.map((p) => [p.id, p.amount])) }
}

describe("computePrizeDistribution (RF-15)", () => {
  // Tabla de referencia entregada por la administración.
  const table: [number, number, number, number][] = [
    // participantes, pozo, campeón, cada categoría del saldo
    [10, 150_000, 75_000, 15_000],
    [12, 180_000, 90_000, 20_000],
    [15, 225_000, 112_500, 27_500],
    [20, 300_000, 150_000, 40_000],
    [30, 450_000, 225_000, 65_000],
    [40, 600_000, 300_000, 90_000],
  ]

  it.each(table)("%i participantes → pozo %i, campeón %i, resto %i", (n, total, champion, share) => {
    const { d, by } = amounts(n)
    expect(d.valid).toBe(true)
    expect(d.total).toBe(total)
    expect(by.champion).toBe(champion)
    expect(by.streak).toBe(share)
    expect(by.specialist).toBe(share)
    expect(by.kda).toBe(share)
    expect(by.perseverance).toBe(15_000)
    expect(by.constant).toBe(15_000)
    expect(d.prizes.reduce((s, p) => s + p.amount, 0)).toBe(total)
  })

  it("el campeón recibe siempre el 50 %", () => {
    for (let n = 4; n <= 100; n++) {
      const { d, by } = amounts(n)
      expect(by.champion).toBe(Math.floor(d.total / 2))
    }
  })

  it("la suma coincide exactamente con el pozo y no hay montos negativos (1..200)", () => {
    for (let n = 1; n <= 200; n++) {
      const { d } = amounts(n)
      if (!d.valid) continue
      expect(d.prizes.reduce((s, p) => s + p.amount, 0)).toBe(d.total)
      expect(d.prizes.every((p) => p.amount >= 0 && Number.isInteger(p.amount))).toBe(true)
    }
  })

  it("reparte los pesos del redondeo de forma determinista (racha → especialista → KDA)", () => {
    // Inscripción hipotética que no divide exacto: pozo 7 × 10.001 = 70.007
    const { d, by } = amounts(7, 10_001)
    expect(d.valid).toBe(true)
    expect(by.champion).toBe(35_003)
    // saldo = 70.007 − 35.003 − 2 × 10.001 = 15.002 → 5.001, 5.001, 5.000
    expect([by.streak, by.specialist, by.kda]).toEqual([5_001, 5_001, 5_000])
    expect(d.prizes.reduce((s, p) => s + p.amount, 0)).toBe(70_007)
  })

  it("pozo insuficiente: advierte y no presenta montos", () => {
    const { d } = amounts(3) // 45.000 − 22.500 − 30.000 < 0
    expect(d.valid).toBe(false)
    expect(d.prizes).toEqual([])
    expect(d.warning).toMatch(/no alcanza/)
  })

  it("con 4 participantes el saldo es 0: válido pero con advertencia", () => {
    const { d, by } = amounts(4)
    expect(d.valid).toBe(true)
    expect(by.streak).toBe(0)
    expect(d.warning).not.toBeNull()
  })

  it("sin participantes no hay pozo", () => {
    const { d } = amounts(0)
    expect(d.valid).toBe(false)
    expect(d.total).toBe(0)
  })

  it("sanea entradas inválidas", () => {
    expect(computePrizeDistribution({ participants: -5, entryFee: FEE }).total).toBe(0)
    expect(computePrizeDistribution({ participants: Number.NaN, entryFee: FEE }).total).toBe(0)
    expect(computePrizeDistribution({ participants: 10.9, entryFee: FEE }).total).toBe(150_000)
  })

  it("los porcentajes suman 100", () => {
    const { d } = amounts(15)
    expect(d.prizes.reduce((s, p) => s + p.percent, 0)).toBeCloseTo(100, 6)
    expect(d.prizes.find((p) => p.id === "champion")?.percent).toBe(50)
  })

  it("admite configuraciones sin categorías de saldo", () => {
    const only: PrizeCategory[] = [
      { id: "champion", name: "C", summary: "", description: "", rules: { ranking: "", tiebreak: "", eligibility: "" }, status: "active", allocation: { kind: "percent", percent: 100 } },
    ]
    const d = computePrizeDistribution({ participants: 3, entryFee: FEE, categories: only })
    expect(d.valid).toBe(true)
    expect(d.prizes[0].amount).toBe(45_000)
  })
})

describe("resolvePoolParticipants", () => {
  it("usa pagos confirmados si están configurados", () => {
    expect(resolvePoolParticipants(12, 20)).toEqual({ participants: 12, basis: "confirmed" })
    expect(resolvePoolParticipants(0, 20)).toEqual({ participants: 0, basis: "confirmed" })
  })
  it("si no, estima con los participantes activos", () => {
    expect(resolvePoolParticipants(null, 20)).toEqual({ participants: 20, basis: "estimated" })
  })
})
