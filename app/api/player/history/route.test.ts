import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

function req(qs: string) {
  return new NextRequest(`http://localhost/api/player/history?${qs}`)
}

describe("GET /api/player/history", () => {
  beforeEach(() => {
    sqlMock.mockReset()
  })

  it("400 con parámetros inválidos (sin tocar la base)", async () => {
    const { GET } = await import("./route")
    expect((await GET(req("gameName=&tagLine=LAS"))).status).toBe(400)
    expect((await GET(req("gameName=Ana&tagLine=%3Cscript%3E"))).status).toBe(400)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it("404 si no es participante registrado", async () => {
    sqlMock.mockResolvedValue([])
    const { GET } = await import("./route")
    expect((await GET(req("gameName=Nadie&tagLine=LAS"))).status).toBe(404)
  })

  it("devuelve partidas con su fecha real, snapshots y última sincronización", async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    sqlMock.mockImplementation((strings: TemplateStringsArray) => {
      const q = strings.join("?")
      if (q.includes("FROM participants")) return Promise.resolve([{ id: "p1" }])
      if (q.includes("MAX(created_at)")) return Promise.resolve([{ inserted_ms: "1764950000000", last_end_ms: "1764960000000" }])
      if (q.includes("FROM match_participants")) {
        return Promise.resolve([{ match_id: "LA2_1", game_start_timestamp: "1764590000000", win: true, kills: 3, deaths: 1, assists: 9, champion_name: "Ahri", game_duration: 1800, team_position: "MIDDLE", team_id: 200 }])
      }
      if (q.includes("FROM rank_snapshots")) return Promise.resolve([{ snapshot_date: "2026-12-01", tier: "GOLD", rank: "I", lp: 50, rank_value: 1650 }])
      return Promise.resolve([])
    })
    const { GET } = await import("./route")
    const res = await GET(req("gameName=Ana&tagLine=LAS"))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.timeZone).toBe("America/Santiago")
    expect(body.matches).toEqual([{ matchId: "LA2_1", ts: 1764590000000, win: true, kills: 3, deaths: 1, assists: 9, championName: "Ahri", teamPosition: "MIDDLE", teamId: 200, duration: 1800, excusedLoss: false, ownRemake: false }])
    expect(body.snapshots[0]).toMatchObject({ date: "2026-12-01", lp: 50 })
    expect(body.lastSyncMs).toBe(1764960000000)
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it("500 genérico ante error de base de datos", async () => {
    sqlMock.mockRejectedValue(new Error("postgres://usuario:clave@host"))
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { GET } = await import("./route")
    const res = await GET(req("gameName=Ana&tagLine=LAS"))
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain("clave")
  })
})
