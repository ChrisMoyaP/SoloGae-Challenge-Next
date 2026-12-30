import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { middleware } from "./middleware"

function limitFor(path: string): string | null {
  const res = middleware(new NextRequest(`http://localhost${path}`, { headers: { "x-forwarded-for": `10.0.0.${path.length}` } }))
  return res.headers.get("X-RateLimit-Limit")
}

describe("middleware: clasificación de rutas (RF-57)", () => {
  it("las rutas de administración usan el límite estricto", () => {
    expect(limitFor("/api/snapshot")).toBe("5")
    expect(limitFor("/api/setup")).toBe("5")
    expect(limitFor("/api/admin/participants/import")).toBe("5")
  })

  it("/api/snapshots (pública) no cae en el límite de administración", () => {
    expect(limitFor("/api/snapshots")).toBe("60")
    expect(limitFor("/api/leaderboard")).toBe("60")
  })
})

describe("ventana de consultas (15-ene 20:00)", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_EVENT_NAME", "SoloGae 2")
    vi.stubEnv("NEXT_PUBLIC_EVENT_START", "2027-01-15T21:00:00-03:00")
    vi.stubEnv("NEXT_PUBLIC_EVENT_END", "2027-02-14T21:00:00-03:00")
    vi.useFakeTimers({ toFake: ["Date"] })
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers() })
  const status = (path: string) => middleware(new NextRequest(`http://localhost${path}`, { headers: { "x-forwarded-for": "10.9.9.9" } })).status

  it("a las 19:59 las API de datos no llegan a la base; contacto y administración sí funcionan", () => {
    vi.setSystemTime(new Date("2027-01-15T19:59:59-03:00"))
    for (const p of ["/api/leaderboard", "/api/challenges", "/api/participants", "/api/twitch/live"]) expect(status(p)).toBe(503)
    for (const p of ["/api/contact", "/api/admin/participants/import", "/api/jobs/status"]) expect(status(p)).toBe(200)
  })

  it("abre a las 20:00 y los resultados siguen visibles tras el fin", () => {
    vi.setSystemTime(new Date("2027-01-15T20:00:00-03:00"))
    expect(status("/api/leaderboard")).toBe(200)
    vi.setSystemTime(new Date("2027-02-20T12:00:00-03:00"))
    expect(status("/api/leaderboard")).toBe(200)
  })
})
