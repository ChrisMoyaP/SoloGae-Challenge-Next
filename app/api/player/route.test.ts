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
})
