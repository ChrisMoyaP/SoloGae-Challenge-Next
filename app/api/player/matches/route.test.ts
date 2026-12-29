import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

function req(qs: string) {
  return new NextRequest(`http://localhost/api/player/matches?${qs}`)
}

function row(i: number) {
  return {
    match_id: `LA2_${i}`, game_start_timestamp: String(1766000000000 - i * 3_600_000), game_duration: 1800,
    champion_name: "Ahri", win: i % 2 === 0, kills: 3, deaths: 1, assists: 9, team_position: "MIDDLE",
    total_minions_killed: 200, kill_participation: 0.5, damage_per_minute: 700, keystone_id: 8112,
    item0: 3031, item1: 0, item2: null, item3: 3006, item4: 0, item5: 0,
    participants_json: [{ puuid: "secreto", championName: "Ahri", teamId: 100, name: "Ana" }],
  }
}

describe("GET /api/player/matches (OBS-07)", () => {
  beforeEach(() => {
    sqlMock.mockReset()
  })

  it("400 con parámetros inválidos sin tocar la base", async () => {
    const { GET } = await import("./route")
    expect((await GET(req("gameName=&tagLine=LAS"))).status).toBe(400)
    expect((await GET(req("gameName=Ana&tagLine=LAS&limit=50"))).status).toBe(400)
    expect((await GET(req("gameName=Ana&tagLine=LAS&offset=-1"))).status).toBe(400)
    expect((await GET(req("gameName=Ana&tagLine=LAS&limit=abc"))).status).toBe(400)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it("404 si no es participante registrado", async () => {
    sqlMock.mockResolvedValue([])
    const { GET } = await import("./route")
    expect((await GET(req("gameName=Nadie&tagLine=LAS"))).status).toBe(404)
  })

  it("pagina desde Neon con total, orden descendente y sin consultar Riot", async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    const queries: { q: string; values: unknown[] }[] = []
    sqlMock.mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) => {
      const q = strings.join("?")
      queries.push({ q, values })
      if (q.includes("FROM participants")) return Promise.resolve([{ id: "p1" }])
      if (q.includes("COUNT(*)")) return Promise.resolve([{ total: 31 }])
      if (q.includes("FROM match_participants")) return Promise.resolve([row(10), row(11)])
      return Promise.resolve([])
    })
    const { GET } = await import("./route")
    const res = await GET(req("gameName=Flyypy&tagLine=LAS&offset=10&limit=10"))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ total: 31, offset: 10, limit: 10, hasMore: true })
    expect(body.matches).toHaveLength(2)
    expect(body.matches[0]).toMatchObject({ matchId: "LA2_10", item0: 3031, item2: 0, item3: 3006 })
    expect(body.matches[0].item6).toBeUndefined()
    expect(JSON.stringify(body)).not.toContain("secreto")
    const list = queries.find((x) => x.q.includes("ORDER BY"))!
    expect(list.q).toContain("ORDER BY game_start_timestamp DESC, match_id DESC")
    expect(list.values).toEqual(expect.arrayContaining([10]))
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it("hasMore=false en la última página", async () => {
    sqlMock.mockImplementation((strings: TemplateStringsArray) => {
      const q = strings.join("?")
      if (q.includes("FROM participants")) return Promise.resolve([{ id: "p2" }])
      if (q.includes("COUNT(*)")) return Promise.resolve([{ total: 31 }])
      if (q.includes("FROM match_participants")) return Promise.resolve([row(30)])
      return Promise.resolve([])
    })
    const { GET } = await import("./route")
    const body = await (await GET(req("gameName=Ultima&tagLine=LAS&offset=30&limit=10"))).json()
    expect(body).toMatchObject({ total: 31, hasMore: false })
  })

  it("500 genérico ante error de base de datos", async () => {
    sqlMock.mockRejectedValue(new Error("postgres://usuario:clave@host"))
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { GET } = await import("./route")
    const res = await GET(req("gameName=Falla&tagLine=LAS"))
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain("clave")
  })
})
