import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { NextRequest } from "next/server"

const lookupMock = vi.fn()
vi.mock("@/lib/participantLookup", () => ({
  findParticipantByRiotId: (...args: unknown[]) => lookupMock(...args),
}))
const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({ default: (s: TemplateStringsArray, ...v: unknown[]) => sqlMock(s.join("?"), v) }))
vi.mock("@/lib/rateLimit", () => ({ enforceRateLimit: () => null }))

import { GET } from "./route"

describe("GET /api/player", () => {
  beforeEach(() => {
    vi.stubEnv("RIOT_API_KEY", "test-key")
    lookupMock.mockReset()
    sqlMock.mockReset()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("devuelve 404 sin consultar a Riot si el Riot ID no es de un participante registrado", async () => {
    lookupMock.mockResolvedValue(null)
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const res = await GET(
      new NextRequest("http://localhost/api/player?gameName=NoInscrito&tagLine=ZZZ"),
    )
    expect(res.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("rango y últimas 5 partidas salen de Neon: nunca consulta Riot", async () => {
    lookupMock.mockResolvedValue({ alias: "Uno", twitch_username: null, region: "LA2", puuid: "stored-puuid" })
    sqlMock.mockImplementation(async (q: string) => {
      if (q.includes("participant_live_status")) return [{ id: "p1", game_name: "Uno", tag_line: "LAS", puuid: "stored-puuid", tier: "GOLD", rank: "I", lp: 10, wins: 3, losses: 2, rank_checked_at: "2026-12-25T00:00:00Z" }]
      if (q.includes("SELECT id FROM participants")) return [{ id: "p1" }]
      if (q.includes("GROUP BY champion_name")) return [{ name: "Ahri", games: 40, wins: 25 }]
      if (q.includes("FROM match_participants")) return [{
        match_id: "LA2_1", game_start_timestamp: "1766000000000", game_duration: 1800, champion_name: "Ahri", win: true, kills: 3, deaths: 1, assists: 9,
        team_id: 100, team_position: "MIDDLE", total_minions_killed: 200, kill_participation: 0.5, damage_per_minute: 700, keystone_id: 8112,
        item0: 1, item1: 0, item2: 0, item3: 0, item4: 0, item5: 0, participants_json: [{ puuid: "secreto", championName: "Ahri", teamId: 100, name: "Uno" }],
      }]
      throw new Error(`Consulta inesperada: ${q}`)
    })
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const res = await GET(new NextRequest("http://localhost/api/player?gameName=Uno&tagLine=LAS"))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.soloQ).toEqual({ tier: "GOLD", rank: "I", leaguePoints: 10, wins: 3, losses: 2 })
    expect(body.matches).toHaveLength(1)
    expect(body.topChamps).toEqual([{ name: "Ahri", games: 40, wins: 25 }]) // de todo el torneo, no de las 5 últimas
    expect(body.topChamps).toHaveLength(1)
    expect(JSON.stringify(body)).not.toContain("secreto")
    const list = sqlMock.mock.calls.find(([q]) => (q as string).includes("OFFSET"))!
    expect((list[1] as unknown[]).slice(-2)).toEqual([5, 0])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
