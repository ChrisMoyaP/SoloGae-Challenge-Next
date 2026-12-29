import { NextRequest } from "next/server"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { generateDataset } from "../../../mocks/generate"
import type { MockDataset } from "../../../mocks/types"

/**
 * RF-109 — Ninguna respuesta pública expone datos privados o técnicos innecesarios.
 * Se ejecutan las rutas REALES sobre la simulación (datos ficticios, sin red ni base de datos)
 * y se busca en el JSON serializado: PUUID (clave y valores), identificadores internos de
 * participantes, motivos de sanciones, estado de pagos individuales, correos y credenciales.
 */
vi.mock("@/lib/db", async () => {
  const { createMockSql } = await import("./sql")
  return { default: createMockSql() }
})

let ds: MockDataset
let store: typeof import("./store")

beforeAll(async () => {
  ds = generateDataset()
  vi.stubEnv("NEXT_PUBLIC_EVENT_NAME", ds.event.name)
  vi.stubEnv("NEXT_PUBLIC_EVENT_START", ds.event.start)
  vi.stubEnv("NEXT_PUBLIC_EVENT_END", ds.event.end)
  vi.stubEnv("CONTACT_TO_EMAIL", "org-privada@example.com")
  vi.stubEnv("RESEND_API_KEY", "re_clave_privada_inerte")
  vi.stubEnv("RIOT_API_KEY", "RGAPI-simulacion-inerte")
  vi.useFakeTimers({ toFake: ["Date"] })
  store = await import("./store")
  const fetchMod = await import("./fetchInterceptor")
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const res = await fetchMod.mockFetchResponse(input)
    if (res === "passthrough") throw new Error("sin red en pruebas")
    return res
  })
  store.setWorldForTests(ds)
  const end = Date.parse(ds.event.end)
  vi.setSystemTime(end + 86_400_000)
  store.setSimNow(end + 86_400_000, true)
})

afterAll(() => {
  store.setWorldForTests(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

const q = (path: string) => new NextRequest(`http://x${path}`)

const PUBLIC_ROUTES: [string, () => Promise<Response>][] = [
  ["participants", async () => (await import("../../../app/api/participants/route")).GET()],
  ["leaderboard", async () => (await import("../../../app/api/leaderboard/route")).GET()],
  ["challenges", async () => (await import("../../../app/api/challenges/route")).GET()],
  ["snapshots", async () => (await import("../../../app/api/snapshots/route")).GET()],
  ["snapshots/today", async () => (await import("../../../app/api/snapshots/today/route")).GET()],
  ["stats/tops", async () => (await import("../../../app/api/stats/tops/route")).GET()],
  ["stats/recent-matches", async () => (await import("../../../app/api/stats/recent-matches/route")).GET()],
  ["stats/best-days", async () => (await import("../../../app/api/stats/best-days/route")).GET()],
  ["tournament-stats", async () => (await import("../../../app/api/tournament-stats/route")).GET()],
  ["prediction", async () => (await import("../../../app/api/prediction/route")).GET()],
  ["coincidencias", async () => (await import("../../../app/api/estadisticas/coincidencias/route")).GET()],
  ["insights", async () => (await import("../../../app/api/participants/insights/route")).GET()],
  ["twitch/live", async () => (await import("../../../app/api/twitch/live/route")).GET()],
  ["riot/live-games", async () => (await import("../../../app/api/riot/live-games/route")).GET()],
  ["riot/active-game", async () => (await import("../../../app/api/riot/active-game/route")).GET()],
  ["riot", async () => (await import("../../../app/api/riot/route")).GET(q("/api/riot?gameName=AuroraBoreal&tagLine=SIM"))],
  ["player/champions", async () => (await import("../../../app/api/player/champions/route")).GET(q("/api/player/champions?gameName=AuroraBoreal&tagLine=SIM"))],
  ["player/records", async () => (await import("../../../app/api/player/records/route")).GET(q("/api/player/records?gameName=AuroraBoreal&tagLine=SIM"))],
  ["player", async () => (await import("../../../app/api/player/route")).GET(q("/api/player?gameName=AuroraBoreal&tagLine=SIM"))],
  ["player/history", async () => (await import("../../../app/api/player/history/route")).GET(q("/api/player/history?gameName=AuroraBoreal&tagLine=SIM"))],
  ["participants/detail", async () => (await import("../../../app/api/participants/detail/route")).GET(q("/api/participants/detail?gameName=AuroraBoreal&tagLine=SIM"))],
  ["contact (GET)", async () => (await import("../../../app/api/contact/route")).GET()],
]

describe("RF-109 — respuestas públicas sin datos privados", () => {
  it("ninguna ruta pública incluye PUUID, IDs internos, sanciones, pagos ni credenciales", async () => {
    const participantIds = ds.participants.map((p) => p.id)
    const puuids = ds.participants.map((p) => p.puuid)
    const sanctionReasons = ds.sanctions.map((s) => s.reason).filter((r) => r.length > 8)
    expect(puuids.length).toBeGreaterThan(0)

    for (const [name, run] of PUBLIC_ROUTES) {
      const res = await run()
      expect(res.status, name).toBe(200)
      const text = await res.text()
      expect(text, `${name}: clave puuid`).not.toMatch(/"puuid"/i)
      expect(text, `${name}: valores de PUUID`).not.toContain("sim-puuid-")
      for (const v of puuids) expect(text.includes(v), `${name}: PUUID ${v}`).toBe(false)
      for (const id of participantIds) expect(text.includes(id), `${name}: id interno ${id}`).toBe(false)
      for (const reason of sanctionReasons) expect(text.includes(reason), `${name}: motivo de sanción`).toBe(false)
      expect(text, `${name}: claves internas`).not.toMatch(/"(participant_id|participantId|payment|paid|reason|email|apiKey|api_key|DATABASE_URL)"/)
      expect(text, `${name}: correo configurado`).not.toContain("org-privada@example.com")
      expect(text, `${name}: credencial`).not.toContain("re_clave_privada_inerte")
    }
  }, 90_000)

  it("se conservan los campos que usa el frontend (ranking, perfiles, partidas)", async () => {
    const lb = await (await (await import("../../../app/api/leaderboard/route")).GET()).json()
    expect(lb[0].data).toEqual({ riotId: expect.any(String), soloQ: expect.anything() })
    expect(lb[0].base).toMatchObject({ alias: expect.any(String), gameName: expect.any(String), tagLine: expect.any(String) })

    const detail = await (await (await import("../../../app/api/participants/detail/route")).GET(q("/api/participants/detail?gameName=AuroraBoreal&tagLine=SIM"))).json()
    expect(detail.matches.length).toBeGreaterThan(0)
    expect(detail.matches[0].participants).toHaveLength(10)
    expect(Object.keys(detail.matches[0].participants[0]).sort()).toEqual([
      "assists", "championName", "cs", "deaths", "distinctions", "isOwn", "kills", "name", "position", "score", "status", "teamId", "tied",
    ])

    const ts = await (await (await import("../../../app/api/tournament-stats/route")).GET()).json()
    expect(ts.players[0]).toMatchObject({ gameName: expect.any(String), tier: expect.anything(), position: 1 })
  }, 60_000)
})
