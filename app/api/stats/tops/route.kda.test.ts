import { describe, it, expect, vi, beforeEach } from "vitest"

const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

const row = (alias: string, k: number, d: number, a: number) => ({
  alias, game_name: alias, tag_line: "TST", games: 10, total_kills: k, total_deaths: d, total_assists: a, avg_cs_per_min: 7,
})

describe("GET /api/stats/tops — KDA (RF-61)", () => {
  beforeEach(() => sqlMock.mockReset())

  it("usa la definición única (K + A) / máx(1, D) sobre totales", async () => {
    sqlMock.mockResolvedValue([row("Ana", 30, 10, 40), row("Bea", 12, 0, 8), row("Cata", 5, 20, 5)])
    const { GET } = await import("./route")
    const body = await (await GET()).json()
    expect(body.kda.map((e: { alias: string; value: number }) => [e.alias, e.value])).toEqual([
      ["Bea", 20], // 0 muertes → divide por 1
      ["Ana", 7],
      ["Cata", 0.5],
    ])
  })
})
