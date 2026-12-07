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

describe("RF-77 llamadas a spectator", () => {
  it("ranking + active-game + live-games: una sola llamada por participante con PUUID", async () => {
    const withPuuid = ds.participants.filter((p) => p.active && p.puuid).length
    expect(withPuuid).toBeGreaterThan(0)
    await (await import("../../../app/api/leaderboard/route")).GET()
    await (await import("../../../app/api/riot/active-game/route")).GET()
    await (await import("../../../app/api/riot/live-games/route")).GET()
    // Antes de RF-77: 3 llamadas por participante (una por ruta).
    expect(spectatorCalls).toHaveLength(withPuuid)
    expect(new Set(spectatorCalls).size).toBe(withPuuid)
  })

  it("dentro de los 30 s no se repite; al vencer, se vuelve a consultar", async () => {
    const before = spectatorCalls.length
    const { invalidateServerCache } = await import("@/lib/serverCache")
    invalidateServerCache("api:") // fuerza a las rutas a recalcular; spectator sigue en caché
    await (await import("../../../app/api/riot/active-game/route")).GET()
    expect(spectatorCalls.length).toBe(before)
    vi.setSystemTime(Date.now() + 31_000)
    invalidateServerCache("api:")
    await (await import("../../../app/api/riot/active-game/route")).GET()
    expect(spectatorCalls.length).toBe(before * 2)
  })
})
