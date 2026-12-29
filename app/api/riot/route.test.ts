import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { NextRequest } from "next/server"

const lookupMock = vi.fn()
vi.mock("@/lib/participantLookup", () => ({
  findParticipantByRiotId: (...args: unknown[]) => lookupMock(...args),
}))
// Ciclo 9: el rango del perfil sale de Neon (participant_live_status), nunca de Riot por visita.
const storedMock = vi.fn()
vi.mock("@/lib/liveStatus", () => ({
  getStoredSoloQ: (...args: unknown[]) => storedMock(...args),
}))

import { GET } from "./route"

function makeRequest(query: string) {
  return new NextRequest(`http://localhost/api/riot${query}`)
}

describe("GET /api/riot", () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    lookupMock.mockReset()
    storedMock.mockReset()
    fetchMock.mockReset()
    vi.stubGlobal("fetch", fetchMock)
    lookupMock.mockResolvedValue({ alias: "Nico", twitch_username: null, puuid: "puuid-1", region: "LA2" })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("devuelve 404 si el Riot ID no es de un participante registrado", async () => {
    lookupMock.mockResolvedValue(null)
    const response = await GET(makeRequest("?gameName=Desconocido&tagLine=XYZ"))
    expect(response.status).toBe(404)
    expect(storedMock).not.toHaveBeenCalled()
  })

  it("devuelve 400 si falta gameName o tagLine", async () => {
    const response = await GET(makeRequest(""))
    expect(response.status).toBe(400)
    const body = await response.json()
    expect(body.error).toMatch(/requeridos/)
  })

  it("ciclo 9: responde el rango guardado en Neon sin clave de Riot y sin consultar Riot", async () => {
    vi.stubEnv("RIOT_API_KEY", "")
    storedMock.mockResolvedValue({ puuid: "puuid-1", riotId: "Nico#LAS", soloQ: { tier: "PLATINUM", rank: "III", lp: 33, wins: 20, losses: 15 } })
    const response = await GET(makeRequest("?gameName=Nico&tagLine=LAS"))
    expect(response.status).toBe(200)
    // RF-109: la respuesta pública no incluye el PUUID.
    expect(await response.json()).toEqual({ riotId: "Nico#LAS", soloQ: { tier: "PLATINUM", rank: "III", lp: 33, wins: 20, losses: 15 } })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("sin rango guardado (sin SoloQ o aún sin datos) devuelve soloQ null", async () => {
    storedMock.mockResolvedValue({ puuid: "puuid-1", riotId: "Nico#LAS", soloQ: null })
    const body = await (await GET(makeRequest("?gameName=Nico&tagLine=LAS"))).json()
    expect(body).toEqual({ riotId: "Nico#LAS", soloQ: null })
  })

  it("error de base de datos → 500 con mensaje genérico", async () => {
    storedMock.mockRejectedValue(new Error("db"))
    const response = await GET(makeRequest("?gameName=Nico&tagLine=LAS"))
    expect(response.status).toBe(500)
    expect((await response.json()).error).toMatch(/Error al obtener datos del jugador/)
  })
})
