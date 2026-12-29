import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

/**
 * RF-02 (ciclo 10): estas pruebas reemplazan a las de la fórmula anterior
 * (rango + winrate × 10 + promedio × 0,5), sustituida por el modelo de src/lib/prediction.ts.
 */
const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))
vi.mock("@/lib/liveStatus", () => ({
  getStoredSoloQ: async (gameName: string) => ({
    soloQ: gameName === "NoRank" ? null : { tier: gameName === "Solo" ? "SILVER" : "GOLD", rank: "I", lp: 50, wins: 90, losses: 10 },
  }),
}))

const START = Date.parse("2026-11-23T00:00:00-03:00")
const END = Date.parse("2026-12-01T00:00:00-03:00")
const HOUR = 3_600_000
const p = (id: string, game_name: string, extra = {}) => ({ id, game_name, tag_line: "LAS", alias: `${game_name}Alias`, puuid: null, competition_status: "active", prize_eligible: "true", twitch_username: null, ...extra })
const kind = (q: string) => (q.includes("FROM participants") ? "participants" : q.includes("FROM match_participants") ? "days" : q.includes("FROM rank_snapshots") ? "baseline" : "?")

let participants: ReturnType<typeof p>[]

describe("GET /api/prediction", () => {
  beforeEach(() => {
    participants = [p("1", "Nico"), p("2", "Solo"), p("3", "NoRank")]
    sqlMock.mockReset()
    sqlMock.mockImplementation(async (strings: TemplateStringsArray) => {
      switch (kind(strings.join("?"))) {
        case "participants": return participants
        case "days": return [
          { participant_id: "1", games: 6, wins: 3, first_ts: String(START + 10 * HOUR), last_ts: String(START + 14 * HOUR) },
          { participant_id: "1", games: 4, wins: 2, first_ts: String(START + 34 * HOUR), last_ts: String(START + 38 * HOUR) },
        ]
        case "baseline": return [{ participant_id: "1", snapshot_date: "2026-11-24", rank_value: 1500 }]
        default: throw new Error("Query inesperada")
      }
    })
    vi.stubGlobal("fetch", vi.fn())
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-11-28T12:00:00-03:00"))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  const get = async () => (await (await import("./route")).GET()).json()

  it("reparte 100 % entre quienes tienen datos, ordena y deja null a quien no tiene rango", async () => {
    const body = await get()
    expect(body.map((r: { alias: string }) => r.alias)).toEqual(["NicoAlias", "SoloAlias", "NoRankAlias"])
    expect(body[0].pct + body[1].pct).toBeCloseTo(100, 8)
    expect(body[0].pct).toBeGreaterThan(body[1].pct)
    expect(body[2].pct).toBeNull()
  })

  it("winrate del torneo (no de la temporada de Riot); 0 sin partidas", async () => {
    const body = await get()
    expect(body[0].winrate).toBe(50)
    expect(body[1].winrate).toBe(0)
  })

  it("excluye a quienes no pueden ganar (descalificados, retirados o sin derecho a premios)", async () => {
    participants = [p("1", "Nico"), p("4", "Desc", { competition_status: "disqualified" }), p("5", "Ret", { twitch_username: "RETIRADO" }), p("6", "Sin", { prize_eligible: "false" })]
    const body = await get()
    expect(body).toHaveLength(1)
    expect(body[0]).toMatchObject({ alias: "NicoAlias", pct: 100 })
  })

  it("filtra por la ventana del evento y nunca consulta la red", async () => {
    vi.setSystemTime(new Date("2026-12-10T12:00:00-03:00"))
    await get()
    const values = (k: string) => sqlMock.mock.calls.find((c) => kind((c[0] as TemplateStringsArray).join("?")) === k)!.slice(1)
    expect(values("days")).toEqual([START, END, "America/Santiago"])
    // Torneo terminado: últimos 7 días del periodo (RF-80).
    expect(values("baseline")).toEqual(["2026-11-24", "2026-11-30"])
    expect(fetch).not.toHaveBeenCalled()
  })
})
