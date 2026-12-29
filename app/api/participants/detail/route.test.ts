import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

describe("GET /api/participants/detail", () => {
  beforeEach(() => sqlMock.mockReset())

  it("sin partidas del torneo devuelve stats en 0 sin dividir por cero", async () => {
    sqlMock.mockResolvedValue([])
    const { GET } = await import("./route")
    const res = await GET(new NextRequest("http://localhost/api/participants/detail?gameName=Ana&tagLine=LAS"))
    const body = await res.json()
    expect(body.matches).toEqual([])
    expect(body.stats).toMatchObject({ games: 0, wins: 0, losses: 0, avgKda: 0 })
  })

  it("filtra por participante activo y ventana del evento", async () => {
    sqlMock.mockResolvedValue([])
    const { GET } = await import("./route")
    await GET(new NextRequest("http://localhost/api/participants/detail?gameName=Bob&tagLine=LAS"))
    const start = Date.parse("2026-11-23T00:00:00-03:00")
    const end = Date.parse("2026-12-01T00:00:00-03:00")
    for (const call of sqlMock.mock.calls) {
      expect((call[0] as TemplateStringsArray).join("?")).toContain("p.active = true")
      expect(call.slice(1, 5)).toEqual(["Bob", "LAS", start, end])
    }
  })

  it("RF-61: KDA acumulado sobre totales, no cociente de promedios", async () => {
    // 2 partidas: 10/0/10 y 0/2/0 → (10 + 10) / 2 = 10. El cociente de promedios daría lo mismo
    // aquí, pero con 0 muertes totales la fórmula anterior devolvía K+A promedio (10) en vez de K+A (20).
    sqlMock.mockImplementation((strings: TemplateStringsArray) =>
      Promise.resolve((strings?.join("?") ?? "").includes("COUNT(*)")
        ? [{ games: 2, wins: 1, avg_kills: 5, avg_deaths: 1, avg_assists: 5, total_kills: 10, total_deaths: 2, total_assists: 10, avg_kp: null, avg_dpm: null, avg_cs_per_min: null }]
        : []))
    const { GET } = await import("./route")
    const body = await (await GET(new NextRequest("http://localhost/api/participants/detail?gameName=Kda&tagLine=LAS"))).json()
    expect(body.stats.avgKda).toBe(10)

    sqlMock.mockImplementation((strings: TemplateStringsArray) =>
      Promise.resolve((strings?.join("?") ?? "").includes("COUNT(*)")
        ? [{ games: 2, wins: 2, avg_kills: 4, avg_deaths: 0, avg_assists: 6, total_kills: 8, total_deaths: 0, total_assists: 12, avg_kp: null, avg_dpm: null, avg_cs_per_min: null }]
        : []))
    const perfect = await (await GET(new NextRequest("http://localhost/api/participants/detail?gameName=Kdb&tagLine=LAS"))).json()
    expect(perfect.stats.avgKda).toBe(20) // (8 + 12) / max(1, 0)
  })
})
