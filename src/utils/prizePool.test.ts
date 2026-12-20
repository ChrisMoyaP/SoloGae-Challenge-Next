import { describe, expect, it } from "vitest"
import { computePrizeDistribution, normalizePoolBasis } from "./prizePool"
import type { PrizeCategory } from "@/constants/prizes"

const FEE = 15_000

function amounts(participants: number, entryFee = FEE) {
  const d = computePrizeDistribution({ participants, entryFee })
  return { d, by: Object.fromEntries(d.prizes.map((p) => [p.id, p.amount])) }
}

describe("computePrizeDistribution (RF-15 / RF-C6-07)", () => {
  // Ciclo 6: campeón 50 % · Top 2 $30.000 · El Constante $15.000 · saldo en tercios.
  // Con la cuota de $15.000 cada tercio es 2.500·n − 15.000.
  const table: [number, number, number, number][] = [
    // pagos, pozo, campeón, cada categoría del saldo
    [6, 90_000, 45_000, 0],
    [10, 150_000, 75_000, 10_000],
    [12, 180_000, 90_000, 15_000],
    [15, 225_000, 112_500, 22_500],
    [20, 300_000, 150_000, 35_000],
    [30, 450_000, 225_000, 60_000],
    [40, 600_000, 300_000, 85_000],
  ]

  it.each(table)("%i pagos → pozo %i, campeón %i, resto %i", (n, total, champion, share) => {
    const { d, by } = amounts(n)
    expect(d.valid).toBe(true)
    expect(d.total).toBe(total)
    expect(by.champion).toBe(champion)
    expect(by.streak).toBe(share)
    expect(by.specialist).toBe(share)
    expect(by.kda).toBe(share)
    expect(by.runner_up).toBe(30_000)
    expect(by.constant).toBe(15_000)
    expect(by).not.toHaveProperty("perseverance")
    expect(share).toBe(2_500 * n - 15_000)
    expect(d.prizes.reduce((s, p) => s + p.amount, 0)).toBe(total)
  })

  it("el campeón recibe siempre el 50 %", () => {
    for (let n = 6; n <= 100; n++) {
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
    // Inscripción hipotética que no divide exacto: pozo 11 × 10.001 = 110.011
    const { d, by } = amounts(11, 10_001)
    expect(d.valid).toBe(true)
    expect(by.champion).toBe(55_005)
    // saldo = 110.011 − 55.005 − 30.000 − 15.000 = 10.006 → 3.336, 3.335, 3.335
    expect([by.streak, by.specialist, by.kda]).toEqual([3_336, 3_335, 3_335])
    expect(d.prizes.reduce((s, p) => s + p.amount, 0)).toBe(110_011)
  })

  // D3 (ciclo 6) reemplaza "pozo insuficiente sin montos": prioridad campeón 50 % → Top 2 → El Constante → tercios.
  it.each([
    // [pagos, campeón, Top 2, El Constante, cada tercio]
    [1, 7_500, 7_500, 0, 0],
    [2, 15_000, 15_000, 0, 0],
    [3, 22_500, 22_500, 0, 0],
    [4, 30_000, 30_000, 0, 0],
    [5, 37_500, 30_000, 7_500, 0],
  ])("pozo insuficiente con %i pagos: prioridad 50 %% → Top 2 → El Constante → tercios", (n, champion, runnerUp, constant, third) => {
    const { d, by } = amounts(n)
    expect(d.valid).toBe(true)
    expect(d.insufficient).toBe(true)
    expect(d.warning).toMatch(/Pozo insuficiente/)
    expect(by).toEqual({ champion, runner_up: runnerUp, constant, streak: third, specialist: third, kda: third })
    expect(d.prizes.every((p) => p.amount >= 0 && Number.isInteger(p.amount))).toBe(true)
    expect(d.prizes.reduce((s, p) => s + p.amount, 0)).toBe(d.total)
  })

  it("pozo insuficiente: marca premio reducido o $0 y conserva el monto nominal", () => {
    const status = (n: number) => Object.fromEntries(amounts(n).d.prizes.map((p) => [p.id, p.status]))
    expect(status(5)).toEqual({ champion: "full", runner_up: "full", constant: "reduced", streak: "zero", specialist: "zero", kda: "zero" })
    expect(status(1)).toEqual({ champion: "full", runner_up: "reduced", constant: "zero", streak: "zero", specialist: "zero", kda: "zero" })
    expect(amounts(5).d.prizes.find((p) => p.id === "constant")?.nominal).toBe(15_000)
    expect(amounts(20).d.insufficient).toBe(false)
    expect(amounts(20).d.prizes.every((p) => p.status === "full")).toBe(true)
  })

  it("pozo insuficiente con cuota no múltiplo: suma exacta y sin negativos", () => {
    const d = computePrizeDistribution({ participants: 3, entryFee: 10_001 }) // 30.003
    const by = Object.fromEntries(d.prizes.map((p) => [p.id, p.amount]))
    expect(by.champion).toBe(15_001)
    expect(by.runner_up).toBe(15_002)
    expect(d.prizes.reduce((s, p) => s + p.amount, 0)).toBe(30_003)
  })

  it("con 6 pagos el saldo es 0: válido pero con advertencia", () => {
    const { d, by } = amounts(6)
    expect(d.valid).toBe(true)
    expect(by.streak).toBe(0)
    expect(d.warning).not.toBeNull()
  })

  it("sin participantes no hay pozo", () => {
    const { d } = amounts(0)
    expect(d.valid).toBe(false)
    expect(d.total).toBe(0)
  })

  it("el orden de presentación es el oficial del ciclo 6", () => {
    expect(amounts(20).d.prizes.map((p) => p.id)).toEqual(["champion", "runner_up", "constant", "streak", "specialist", "kda"])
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

// RF-C7-05: resolvePoolParticipants (pagos confirmados por variable de entorno) se reemplazó por el
// pozo del servidor; solo queda normalizar la base de resultados anteriores al ciclo 7.
describe("normalizePoolBasis", () => {
  it("congelado o confirmado (ciclo 6) → frozen", () => {
    expect(normalizePoolBasis("frozen")).toBe("frozen")
    expect(normalizePoolBasis("confirmed")).toBe("frozen")
  })
  it("calculado o estimado (ciclo 6) → calculated", () => {
    expect(normalizePoolBasis("calculated")).toBe("calculated")
    expect(normalizePoolBasis("estimated")).toBe("calculated")
  })
})
