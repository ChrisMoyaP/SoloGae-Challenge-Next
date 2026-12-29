import { readFileSync } from "node:fs"
import path from "node:path"
import { NextRequest } from "next/server"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * RF-101 — Rutas reales con DEMO_MODE=true: aislamiento de Neon y Riot, Twitch solo para flyypy.
 * `realFetch` representa la red: cualquier llamada que llegue aquí habría salido del proceso.
 */
const neonSpy = vi.fn(() => {
  throw new Error("Neon no debe crearse en DEMO")
})
vi.mock("@neondatabase/serverless", () => ({ neon: neonSpy }))

const readData = <T,>(file: string) => JSON.parse(readFileSync(path.join(process.cwd(), "mocks", "data", file), "utf8")) as T
const event = readData<{ start: string; end: string }>("event.json")
/**
 * La DEMO no tiene datos propios: sirve el dataset de simulación (mocks/data) con un participante
 * adaptado (applyDemoOverrides). La cantidad esperada sale de ese mismo dataset, no de un número fijo:
 * el ciclo 5 (RF-126) agregó 5 perfiles (20 → 25) y la prueba quedó desfasada al fusionar la DEMO.
 */
const datasetParticipants = readData<{ gameName: string; active: boolean }[]>("participants.json")
const EXPECTED_DEMO_PARTICIPANTS = datasetParticipants.filter((p) => p.active).length
const network: string[] = []
let helix: (url: string) => Response = () => new Response("{}", { status: 500 })

beforeAll(() => {
  vi.stubEnv("DEMO_MODE", "true")
  vi.stubEnv("DATABASE_URL", "postgresql://no-usar:no-usar@neon-real.invalid/db")
  vi.stubEnv("NEXT_PUBLIC_EVENT_START", event.start)
  vi.stubEnv("NEXT_PUBLIC_EVENT_END", event.end)
  vi.stubEnv("TWITCH_CLIENT_ID", "")
  vi.stubEnv("TWITCH_CLIENT_SECRET", "")
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input)
    network.push(url)
    return helix(url)
  })
})

afterAll(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

beforeEach(() => {
  network.length = 0
})

const json = async (res: Response) => {
  expect(res.status).toBe(200)
  return res.json()
}

describe("RF-101 DEMO sobre las rutas reales", () => {
  it("ranking, desafíos y perfil de Flyypy con datos ficticios: sin Neon ni Riot reales", async () => {
    const rows = await json(await (await import("../../../app/api/leaderboard/route")).GET())
    // Todos los participantes activos del dataset, ni más ni menos (hoy 25), y Flyypy una sola vez.
    expect(EXPECTED_DEMO_PARTICIPANTS).toBeGreaterThan(0)
    expect(rows.length).toBe(EXPECTED_DEMO_PARTICIPANTS)
    expect(rows.filter((r: { base: { gameName: string } }) => r.base.gameName === "Flyypy")).toHaveLength(1)
    // El participante adaptado (Racha Dorada) ya no aparece con su nombre ficticio.
    expect(datasetParticipants.some((p) => p.gameName === "RachaDorada")).toBe(true)
    expect(rows.some((r: { base: { gameName: string } }) => r.base.gameName === "RachaDorada")).toBe(false)
    const fly = rows.find((r: { base: { gameName: string } }) => r.base.gameName === "Flyypy")
    expect(fly.base).toMatchObject({ alias: "Flyypy Peladito", tagLine: "6969", region: "LA2", twitch: "flyypy" })
    expect(fly.data.soloQ).not.toBeNull()
    expect(fly.tournament.games).toBeGreaterThan(0)
    const challenges = await json(await (await import("../../../app/api/challenges/route")).GET())
    expect(challenges.players.some((p: { gameName: string }) => p.gameName === "Flyypy")).toBe(true)
    const { GET } = await import("../../../app/api/player/route")
    const profile = await json(await GET(new NextRequest("http://x/api/player?gameName=Flyypy&tagLine=6969")))
    expect(profile).toBeTruthy()
    expect(neonSpy).not.toHaveBeenCalled()
    expect(network.filter((u) => /riotgames\.com|neon\.tech/.test(u))).toEqual([])
    expect(network).toEqual([])
  }, 60_000)

  it("escrituras del emulador bloqueadas", async () => {
    const sql = (await import("@/lib/db")).default
    await expect(sql`INSERT INTO rank_snapshots (participant_id) VALUES (${"x"})`).rejects.toThrow()
    await expect(sql`UPDATE participants SET puuid = ${"x"} WHERE id = ${"y"}`).rejects.toThrow()
  })

  it("Twitch sin credenciales: canal de flyypy sin afirmar que está en directo", async () => {
    const res = await json(await (await import("../../../app/api/twitch/live/route")).GET())
    expect(res.status).toBe("unverified")
    expect(res.streamers).toEqual([expect.objectContaining({ username: "flyypy", alias: "Flyypy Peladito", viewers: 0, startedAt: null })])
    expect(network).toEqual([])
  })

  it("Twitch con credenciales: solo consulta flyypy; en directo u offline (TV durmiendo)", async () => {
    vi.stubEnv("TWITCH_CLIENT_ID", "id-de-prueba")
    vi.stubEnv("TWITCH_CLIENT_SECRET", "secreto-de-prueba")
    let live = true
    helix = (url) => {
      if (url.startsWith("https://id.twitch.tv/")) return Response.json({ access_token: "t", expires_in: 3600 })
      if (url.includes("/helix/streams")) {
        return Response.json({ data: live ? [{ user_login: "flyypy", title: "Directo", viewer_count: 5, started_at: "2026-12-07T12:00:00Z", thumbnail_url: "https://static-cdn.jtvnw.net/x-{width}x{height}.jpg" }] : [] })
      }
      if (url.includes("/helix/users")) return Response.json({ data: [{ login: "flyypy", profile_image_url: "https://static-cdn.jtvnw.net/a.png" }] })
      return new Response("{}", { status: 404 })
    }
    const route = await import("../../../app/api/twitch/live/route")
    const on = await json(await route.GET())
    expect(on.status).toBe("ok")
    expect(on.streamers.map((s: { username: string }) => s.username)).toEqual(["flyypy"])
    const helixCalls = network.filter((u) => u.includes("/helix/"))
    expect(helixCalls.length).toBeGreaterThan(0)
    for (const u of helixCalls) {
      const params = new URL(u).searchParams
      expect([...params.getAll("user_login"), ...params.getAll("login")]).toEqual(["flyypy"])
    }
    // started_at real trasladado al reloj de la demo (misma antigüedad relativa).
    const { realNow } = await import("@/mock/clock")
    const elapsedReal = realNow() - Date.parse("2026-12-07T12:00:00Z")
    expect(Date.now() - Date.parse(on.streamers[0].startedAt)).toBeCloseTo(elapsedReal, -3)

    live = false
    ;(await import("@/lib/serverCache")).invalidateServerCache()
    const off = await json(await route.GET())
    expect(off).toMatchObject({ status: "ok", streamers: [] })
  })
})
