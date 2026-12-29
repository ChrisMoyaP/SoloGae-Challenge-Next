import { describe, expect, it } from "vitest"
import { buildDailyData, buildIntradayData, chartValues, withUnranked } from "./chartData"

describe("datos del gráfico de rango", () => {
  it("diario: un punto por día con el cierre", () => {
    const data = buildDailyData([
      { alias: "Diego", snapshots: [{ date: "2026-12-21", tier: "EMERALD", rank: "I", lp: 12, rankValue: 2412 }, { date: "2026-12-20", tier: "EMERALD", rank: "I", lp: 12, rankValue: 2412 }] },
    ])
    expect(data.map((d) => d.x)).toEqual(["2026-12-20", "2026-12-21"])
    expect(data[0].Diego_meta).toBe("Esmeralda I · 12 LP")
  })

  it("sin clasificar: agrega la serie con su etiqueta y no altera a los demás", () => {
    const base = [{ x: "2026-12-20", Diego: 2412 }]
    expect(withUnranked(base, ["JB"], [2160], "Sin clasificar")).toEqual([{ x: "2026-12-20", Diego: 2412, JB: 2160, JB_meta: "Sin clasificar" }])
    expect(base[0]).not.toHaveProperty("JB")
  })

  it("cada 30 min: une franjas, no interpola huecos y marca datos reutilizados", () => {
    const p = (slot: string, lp: number, capturedAt = slot) => ({ slot, capturedAt, tier: "EMERALD", rank: "II", lp, rankValue: 2300 + lp })
    const data = buildIntradayData([
      { alias: "Diego", points: [p("2026-12-20T18:30:00.000Z", 74), p("2026-12-20T19:30:00.000Z", 52, "2026-12-20T19:00:10.000Z")] },
      { alias: "Meeex", points: [p("2026-12-20T19:00:00.000Z", 99)] },
    ])
    expect(data.map((d) => d.x)).toEqual(["2026-12-20T18:30:00.000Z", "2026-12-20T19:00:00.000Z", "2026-12-20T19:30:00.000Z"])
    expect(data[1].Diego).toBeUndefined() // franja sin captura de Diego: hueco, no valor inventado
    expect(data[2].Diego_capturedAt).toBe("2026-12-20T19:00:10.000Z")
    expect(data[0].Diego_capturedAt).toBeUndefined()
    expect(chartValues(data, ["Diego"])).toEqual([2374, 2352])
  })
})
