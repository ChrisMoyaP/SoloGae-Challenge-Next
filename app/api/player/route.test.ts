import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { NextRequest } from "next/server"

const lookupMock = vi.fn()
vi.mock("@/lib/participantLookup", () => ({
  findParticipantByRiotId: (...args: unknown[]) => lookupMock(...args),
}))
vi.mock("@/lib/rateLimit", () => ({ enforceRateLimit: () => null }))

import { GET } from "./route"

describe("GET /api/player", () => {
  beforeEach(() => {
    vi.stubEnv("RIOT_API_KEY", "test-key")
    lookupMock.mockReset()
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

  describe("RF-79 reutiliza el PUUID almacenado", () => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

    it("con PUUID guardado no consulta Riot por Riot ID", async () => {
      lookupMock.mockResolvedValue({ alias: "Uno", twitch_username: null, region: "LA2", puuid: "stored-puuid" })
      const urls: string[] = []
      vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        urls.push(url)
        if (url.includes("/entries/by-puuid/stored-puuid")) return json([{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "I", leaguePoints: 10, wins: 1, losses: 1 }])
        if (url.includes("/ids?")) return json([])
        throw new Error(`URL inesperada ${url}`)
      }))
      const res = await GET(new NextRequest("http://localhost/api/player?gameName=UnoPuuid&tagLine=LAS"))
      expect(res.status).toBe(200)
      expect(urls.some((u) => u.includes("by-riot-id"))).toBe(false)
    })

    it("PUUID rechazado (400, otra clave de API): verifica una sola vez por Riot ID", async () => {
      lookupMock.mockResolvedValue({ alias: "Dos", twitch_username: null, region: "LA2", puuid: "old-key-puuid" })
      const urls: string[] = []
      vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        urls.push(url)
        if (url.includes("/entries/by-puuid/old-key-puuid")) return json({ status: { message: "Exception decrypting" } }, 400)
        if (url.includes("by-riot-id")) return json({ puuid: "new-puuid" })
        if (url.includes("/entries/by-puuid/new-puuid")) return json([])
        if (url.includes("/ids?")) return json([])
        throw new Error(`URL inesperada ${url}`)
      }))
      const res = await GET(new NextRequest("http://localhost/api/player?gameName=DosPuuid&tagLine=LAS"))
      expect(res.status).toBe(200)
      expect(urls.filter((u) => u.includes("by-riot-id"))).toHaveLength(1)
      expect(urls.some((u) => u.includes("by-puuid/new-puuid/ids"))).toBe(true)
    })
  })
})
