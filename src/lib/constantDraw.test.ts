import { describe, it, expect } from "vitest"
import { runConstantDraw } from "./constantDraw"

const A = { gameName: "Ficticio A", tagLine: "TST" }
const B = { gameName: "ficticio b", tagLine: "tst" }
const C = { gameName: "Ficticio C", tagLine: "TST" }

describe("sorteo de El Constante (RF-72)", () => {
  it("es determinista y verificable: misma semilla y candidatos → mismo ganador", () => {
    const r1 = runConstantDraw([A, B, C], "semilla-publica-123")
    const r2 = runConstantDraw([C, A, B], "semilla-publica-123") // el orden de entrada no importa
    expect(r2.winner).toEqual(r1.winner)
    expect(r1.digest).toMatch(/^[a-f0-9]{64}$/)
    expect(r1.candidates.map((c) => c.gameName.toLowerCase())).toEqual(["ficticio a", "ficticio b", "ficticio c"])
  })

  it("no favorece a nadie: con muchas semillas cada candidato gana ~1/n", () => {
    const wins = new Map<string, number>()
    for (let i = 0; i < 3000; i++) {
      const w = runConstantDraw([A, B, C], `semilla-${i}`).winner.gameName.toLowerCase()
      wins.set(w, (wins.get(w) ?? 0) + 1)
    }
    for (const n of wins.values()) expect(n).toBeGreaterThan(850) // esperado 1000
    expect(wins.size).toBe(3)
  })

  it("rechaza semillas débiles y menos de dos candidatos (duplicados cuentan una vez)", () => {
    expect(() => runConstantDraw([A, B], "corta")).toThrow()
    expect(() => runConstantDraw([A, { ...A, gameName: "FICTICIO A" }], "semilla-publica-123")).toThrow()
  })
})
