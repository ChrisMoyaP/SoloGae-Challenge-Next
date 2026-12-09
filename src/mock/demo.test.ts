import { readFileSync } from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { MockDataset } from "../../mocks/types"
import { applyDemoOverrides, DEMO_STREAMER, demoClockBootstrapScript, demoClockOffset, msSinceChileMidnight } from "./demo"
import { demoEnabledFor, isDemoMode, isMockDataEnabled, mockEnabledFor } from "./guard"
import { demoTwitchAllowed } from "./server/fetchInterceptor"

/** RF-101 — Modo DEMO. */
const dir = path.join(process.cwd(), "mocks", "data")
const read = <T,>(f: string) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as T
const dataset = (): MockDataset => ({
  event: read("event.json"), participants: read("participants.json"), matches: read("matches.json"), snapshots: read("snapshots.json"),
  streams: read("streams.json"), payments: read("payments.json"), sanctions: read("sanctions.json"), draws: read("draws.json"),
})

afterEach(() => vi.unstubAllEnvs())

describe("activación (solo variable de servidor)", () => {
  it("solo DEMO_MODE=true exacto; no habilita la simulación local ni su panel", () => {
    expect(demoEnabledFor({ DEMO_MODE: "true" })).toBe(true)
    for (const v of [undefined, "", "1", "TRUE", "yes", "false"]) expect(demoEnabledFor({ DEMO_MODE: v })).toBe(false)
    expect(mockEnabledFor({ DEMO_MODE: "true", NODE_ENV: "production" })).toBe(false)
    vi.stubEnv("DEMO_MODE", "true")
    expect(isDemoMode()).toBe(true)
    expect(isMockDataEnabled()).toBe(true)
    vi.stubEnv("DEMO_MODE", "")
    expect(isMockDataEnabled()).toBe(false)
  })
})

describe("datos de la demo", () => {
  it("Flyypy reemplaza a Racha Dorada (mismas partidas y snapshots) sin modificar los JSON", () => {
    const original = dataset()
    const before = JSON.stringify(original.participants)
    const demo = applyDemoOverrides(original)
    expect(JSON.stringify(original.participants)).toBe(before)
    const fly = demo.participants.filter((p) => p.gameName === DEMO_STREAMER.gameName)
    expect(fly).toHaveLength(1)
    expect(fly[0]).toMatchObject({ alias: "Flyypy Peladito", gameName: "Flyypy", tagLine: "6969", region: "LA2", twitchUsername: "flyypy", active: true })
    const old = original.participants.find((p) => p.id === fly[0].id)!
    expect(old.alias).toBe("Racha Dorada")
    expect(demo.matches.filter((m) => m.participantId === fly[0].id).length).toBeGreaterThan(100)
    expect(demo.snapshots.some((s) => s.participantId === fly[0].id)).toBe(true)
    // En los listados de jugadores de cada partida aparece con el nuevo nombre.
    const names = demo.matches.flatMap((m) => m.participants).filter((pt) => pt.puuid === fly[0].puuid).map((pt) => pt.name)
    expect(new Set(names)).toEqual(new Set(["Flyypy"]))
    expect(JSON.stringify(demo.matches)).not.toContain("RachaDorada")
  })

  it("sin streams ficticios: solo flyypy tiene canal (se conserva el marcador RETIRADO)", () => {
    const demo = applyDemoOverrides(dataset())
    expect(demo.streams).toEqual([])
    const channels = demo.participants.map((p) => p.twitchUsername).filter(Boolean)
    expect(new Set(channels)).toEqual(new Set(["flyypy", "RETIRADO"]))
  })
})

describe("reloj de la demo", () => {
  const start = Date.parse("2027-01-15T00:00:00-03:00")

  it("día 20 del torneo a la hora actual de Chile, igual en cualquier instancia", () => {
    const real = Date.parse("2026-12-07T15:42:10.250-03:00")
    const sim = real + demoClockOffset(real, start)
    expect(new Date(sim).toISOString()).toBe(new Date(Date.parse("2027-02-03T15:42:10.250-03:00")).toISOString())
    expect(msSinceChileMidnight(real)).toBe(((15 * 60 + 42) * 60 + 10) * 1000 + 250)
    // Otro instante del mismo día real: mismo desfase (el reloj avanza).
    expect(demoClockOffset(real + 3_600_000, start)).toBe(demoClockOffset(real, start))
  })

  it("el script del navegador instala el mismo desfase que el servidor", () => {
    const real = Date.parse("2026-12-07T23:05:00-03:00")
    class FakeDate extends Date {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [real]) as [number]))
      }
      static now() { return real }
    }
    const window: Record<string, unknown> = {}
    vm.runInNewContext(demoClockBootstrapScript(start), { window, Date: FakeDate, Intl, Reflect })
    const SimDate = window.Date as DateConstructor
    expect(SimDate.now() - real).toBe(demoClockOffset(real, start))
  })
})

describe("Twitch en DEMO", () => {
  it("solo el token y las consultas de flyypy", () => {
    expect(demoTwitchAllowed(new URL("https://id.twitch.tv/oauth2/token"))).toBe(true)
    expect(demoTwitchAllowed(new URL("https://api.twitch.tv/helix/streams?first=100&user_login=flyypy"))).toBe(true)
    expect(demoTwitchAllowed(new URL("https://api.twitch.tv/helix/users?login=Flyypy"))).toBe(true)
    expect(demoTwitchAllowed(new URL("https://api.twitch.tv/helix/streams?user_login=flyypy&user_login=sim_auroraboreal"))).toBe(false)
    expect(demoTwitchAllowed(new URL("https://api.twitch.tv/helix/streams"))).toBe(false)
    expect(demoTwitchAllowed(new URL("https://api.twitch.tv/helix/channels?broadcaster_id=1"))).toBe(false)
    expect(demoTwitchAllowed(new URL("http://api.twitch.tv/helix/streams?user_login=flyypy"))).toBe(false)
  })
})
