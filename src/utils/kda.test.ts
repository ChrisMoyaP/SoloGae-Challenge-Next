import { describe, it, expect } from "vitest"
import {
  averageMatchKda,
  calcKda,
  compareKdaTotals,
  countPerfectKdaMatches,
  formatKda,
  isPerfectKdaMatch,
  perfectKdaRate,
  sumKdaTotals,
} from "./kda"

describe("KDA acumulado (RF-61)", () => {
  it("(K + A) / máx(1, D) sobre totales", () => {
    expect(calcKda({ kills: 10, deaths: 4, assists: 6 })).toBe(4)
    expect(calcKda({ kills: 7, deaths: 3, assists: 2 })).toBe(3)
  })

  it("cero muertes: divide por 1", () => {
    expect(calcKda({ kills: 4, deaths: 0, assists: 6 })).toBe(10)
  })

  it("cero partidas / todo en cero → 0", () => {
    expect(calcKda(sumKdaTotals([]))).toBe(0)
    expect(calcKda({ kills: 0, deaths: 0, assists: 0 })).toBe(0)
  })

  it("valores nulos, negativos o inválidos cuentan como 0", () => {
    const bad = { kills: Number.NaN, deaths: -3, assists: Number.POSITIVE_INFINITY }
    expect(calcKda(bad)).toBe(0)
    expect(sumKdaTotals([{ kills: 2 }, { deaths: 1, assists: 3 }, { kills: null as unknown as number }])).toEqual({ kills: 2, deaths: 1, assists: 3 })
  })

  it("acumulado ≠ promedio de KDA por partida", () => {
    const games = [
      { kills: 10, deaths: 0, assists: 10 }, // 20
      { kills: 1, deaths: 10, assists: 1 }, // 0.2
    ]
    expect(calcKda(sumKdaTotals(games))).toBeCloseTo(22 / 10)
    expect(averageMatchKda(games)).toBeCloseTo(10.1)
    expect(averageMatchKda([])).toBeNull()
  })

  it("comparación exacta (sin redondeo) y empates", () => {
    // 3.333… vs 3.33 al mostrar: con precisión completa A es mayor.
    const a = { kills: 10, deaths: 3, assists: 0 }
    const b = { kills: 333, deaths: 100, assists: 0 }
    expect(formatKda(calcKda(a))).toBe(formatKda(calcKda(b)))
    expect(compareKdaTotals(a, b)).toBeLessThan(0)
    expect(compareKdaTotals(b, a)).toBeGreaterThan(0)
    // Mismo cociente con totales distintos → empate exacto.
    expect(compareKdaTotals({ kills: 6, deaths: 2, assists: 0 }, { kills: 2, deaths: 1, assists: 1 })).toBe(0)
    // 0 muertes en ambos.
    expect(compareKdaTotals({ kills: 3, deaths: 0, assists: 0 }, { kills: 2, deaths: 0, assists: 1 })).toBe(0)
  })

  it("formatKda", () => {
    expect(formatKda(3.456)).toBe("3.46")
    expect(formatKda(null)).toBe("—")
    expect(formatKda(Number.NaN)).toBe("—")
  })
})

describe("KDA perfecto por partida (RF-68)", () => {
  it.each([
    [10, 0, 5, true],
    [0, 0, 12, true],
    [1, 0, 0, true],
    [0, 0, 1, true],
    [0, 0, 0, false],
    [15, 1, 20, false],
  ])("%i/%i/%i → %s", (kills, deaths, assists, expected) => {
    expect(isPerfectKdaMatch({ kills, deaths, assists })).toBe(expected)
  })

  it("muertes ausentes o inválidas no son perfectas; el resultado no influye", () => {
    expect(isPerfectKdaMatch({ kills: 3, assists: 1 })).toBe(false)
    expect(isPerfectKdaMatch({ kills: 3, deaths: Number.NaN, assists: 1 })).toBe(false)
    expect(countPerfectKdaMatches([{ kills: 1, deaths: 0, assists: 0 }, { kills: 0, deaths: 0, assists: 0 }, { kills: 2, deaths: 1, assists: 0 }])).toBe(1)
  })

  it("porcentaje", () => {
    expect(perfectKdaRate(1, 4)).toBe(25)
    expect(perfectKdaRate(0, 0)).toBeNull()
  })
})
