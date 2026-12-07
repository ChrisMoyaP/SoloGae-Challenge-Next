import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/serverCache", () => ({ withServerCache: (_k: string, _t: number, fn: () => unknown) => fn() }))

import { fetchRiotPlayerSoloQ } from "./RiotServerService"

/** RF-79 — Reutilización del PUUID almacenado en las consultas de rango. */
describe("fetchRiotPlayerSoloQ (RF-79)", () => {
  afterEach(() => vi.unstubAllGlobals())
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  const entry = { queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "I", leaguePoints: 50, wins: 3, losses: 2 }

  function stub(routes: (url: string) => Response) {
    const urls: string[] = []
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return routes(String(input))
    }))
    return urls
  }

  it("con PUUID conocido: una sola llamada (rango), sin Riot ID; un cambio de Riot ID no afecta", async () => {
    const urls = stub((u) => (u.includes("/entries/by-puuid/known") ? json([entry]) : json({}, 404)))
    const r = await fetchRiotPlayerSoloQ("NombreNuevo", "TAG", "known", "LA2")
    expect(r.soloQ?.lp).toBe(50)
    expect(r.puuid).toBe("known")
    expect(urls).toHaveLength(1)
  })

  it("sin PUUID: lo resuelve por Riot ID", async () => {
    const urls = stub((u) => (u.includes("by-riot-id") ? json({ puuid: "resuelto" }) : json([entry])))
    expect((await fetchRiotPlayerSoloQ("A", "B", null, "LA2")).puuid).toBe("resuelto")
    expect(urls.filter((u) => u.includes("by-riot-id"))).toHaveLength(1)
  })

  it("PUUID rechazado con 400: verifica por Riot ID una vez y devuelve el nuevo PUUID", async () => {
    const urls = stub((u) =>
      u.includes("/entries/by-puuid/viejo") ? json({}, 400) : u.includes("by-riot-id") ? json({ puuid: "nuevo" }) : json([entry]),
    )
    const r = await fetchRiotPlayerSoloQ("A", "B", "viejo", "LA2")
    expect(r.puuid).toBe("nuevo")
    expect(urls.filter((u) => u.includes("by-riot-id"))).toHaveLength(1)
  })

  it("otros errores con PUUID conocido (429, 500) no disparan consultas por Riot ID", async () => {
    const urls = stub(() => json({}, 429))
    await expect(fetchRiotPlayerSoloQ("A", "B", "known", "LA2")).rejects.toThrow(/429/)
    expect(urls.some((u) => u.includes("by-riot-id"))).toBe(false)
  })
})
