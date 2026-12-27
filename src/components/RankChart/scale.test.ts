import { describe, expect, it } from "vitest"
import { calcRankValue } from "@/utils/calcRankValue"
import { divisionLabel, formatRankDelta, rankAxis, unrankedBand } from "./scale"

describe("eje de rango ajustado (gráfico de evolución)", () => {
  it("etiqueta el inicio de cada división según calcRankValue", () => {
    expect(divisionLabel(calcRankValue("EMERALD", "IV", 0))).toBe("Esm IV")
    expect(divisionLabel(calcRankValue("EMERALD", "I", 0))).toBe("Esm I")
    expect(divisionLabel(calcRankValue("DIAMOND", "IV", 0))).toBe("Dia IV")
    expect(divisionLabel(calcRankValue("PLATINUM", "II", 0))).toBe("Plat II")
    expect(divisionLabel(calcRankValue("MASTER", "I", 10))).toBe("Master+")
  })

  it("ajusta el dominio a los datos reales del 20-21/12 y marca cada división", () => {
    // Meeex E III 89 (2289) … Flyypy E I 76 (2476)
    const { domain, ticks } = rankAxis([2289, 2366, 2394, 2412, 2476])
    expect(domain).toEqual([2200, 2500])
    expect(ticks).toEqual([2200, 2300, 2400, 2500])
  })

  it("con un solo valor deja margen y usa marcas por liga si el rango es amplio", () => {
    expect(rankAxis([2412]).domain).toEqual([2300, 2600])
    expect(rankAxis([300, 2500]).ticks.every((t) => t % 400 === 0)).toBe(true)
    expect(rankAxis([]).domain).toEqual([0, 3000])
  })
})

describe("franja sin clasificar", () => {
  it("queda bajo la escala, con una altura distinta por jugador", () => {
    const { bottom, middle, values } = unrankedBand([2200, 2600], 3)
    expect(bottom).toBe(2120)
    expect(middle).toBe(2160)
    expect(new Set(values).size).toBe(3)
    expect(values.every((v) => v < 2200 && v > bottom)).toBe(true)
    expect(unrankedBand([2200, 2600], 1).values).toEqual([middle])
  })
})

describe("variación en LP (badge del perfil)", () => {
  it("usa LP equivalentes y no porcentaje", () => {
    // Diego 20/12: Esm II 74 (2374) → Esm I 12 (2412) = +38 LP
    expect(formatRankDelta([2374, 2352, 2412])).toBe("+38 LP")
    expect(formatRankDelta([2394, 2366])).toBe("−28 LP")
    expect(formatRankDelta([2412, 2412])).toBe("±0 LP")
    expect(formatRankDelta([2412])).toBe("—")
  })
})
