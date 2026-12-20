import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { generateDataset } from "../../../mocks/generate"
import type { MockDataset } from "../../../mocks/types"

/**
 * RF-77 — Auditoría de llamadas a spectator-v5 (solo con datos ficticios, sin Riot real).
 * Se cuentan las llamadas que hacen las rutas reales de ranking, active-game y live-games con la
 * caché del servidor ACTIVA (SERVER_CACHE_IN_TESTS=1).
 */
vi.mock("@/lib/db", async () => {
  const { createMockSql } = await import("./sql")
  return { default: createMockSql() }
})

let ds: MockDataset
let store: typeof import("./store")
const spectatorCalls: string[] = []
const DAY = 86_400_000

beforeAll(async () => {
  ds = generateDataset()
  vi.stubEnv("NEXT_PUBLIC_EVENT_NAME", ds.event.name)
  vi.stubEnv("NEXT_PUBLIC_EVENT_START", ds.event.start)
  vi.stubEnv("NEXT_PUBLIC_EVENT_END", ds.event.end)
  vi.stubEnv("SERVER_CACHE_IN_TESTS", "1")
  vi.useFakeTimers({ toFake: ["Date"] })
  store = await import("./store")
  const fetchMod = await import("./fetchInterceptor")
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes("/lol/spectator/v5/")) spectatorCalls.push(url)
    const res = await fetchMod.mockFetchResponse(input)
    if (res === "passthrough") throw new Error("sin red en pruebas")
    return res
  })
  store.setWorldForTests(ds)
  const now = Date.parse(ds.event.start) + 10 * DAY
  vi.setSystemTime(now)
  store.setSimNow(now, true)
})

afterAll(async () => {
  ;(await import("@/lib/serverCache")).invalidateServerCache()
  store.setWorldForTests(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe("RF-77 / ciclo 9 — llamadas a Riot desde las rutas públicas", () => {
  // Ciclo 9 (reemplaza la regla de RF-77 "una llamada por participante"): las rutas públicas leen el
  // estado guardado por los trabajos (participant_live_status) y NUNCA consultan Riot por visita.
  it("ranking + active-game + live-games + perfil: ninguna llamada a spectator ni a league", async () => {
    const riotCalls: string[] = []
    const fetchMod = await import("./fetchInterceptor")
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes("api.riotgames.com")) riotCalls.push(url)
      const res = await fetchMod.mockFetchResponse(input)
      if (res === "passthrough") throw new Error("sin red en pruebas")
      return res
    })
    await (await import("../../../app/api/leaderboard/route")).GET()
    await (await import("../../../app/api/riot/active-game/route")).GET()
    await (await import("../../../app/api/riot/live-games/route")).GET()
    const p = ds.participants.find((x) => x.active)!
    const { NextRequest } = await import("next/server")
    await (await import("../../../app/api/riot/route")).GET(new NextRequest(`http://localhost/api/riot?gameName=${encodeURIComponent(p.gameName)}&tagLine=${encodeURIComponent(p.tagLine)}`))
    expect(spectatorCalls).toHaveLength(0)
    expect(riotCalls).toHaveLength(0)
  })
})
