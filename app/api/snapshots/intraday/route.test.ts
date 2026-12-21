import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { NextRequest } from "next/server"

const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

const req = (qs = "") => new NextRequest(`http://localhost/api/snapshots/intraday${qs}`)

describe("GET /api/snapshots/intraday", () => {
  beforeEach(() => {
    sqlMock.mockReset()
    vi.useFakeTimers({ toFake: ["Date"] })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("400 con horas no permitidas, sin tocar la base", async () => {
    const { GET } = await import("./route")
    for (const qs of ["?hours=12", "?hours=abc", "?hours=-24"]) expect((await GET(req(qs))).status).toBe(400)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it("agrupa las capturas de 30 min por jugador, sin consultar Riot", async () => {
    vi.setSystemTime(new Date("2026-11-25T19:10:00Z"))
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    sqlMock.mockResolvedValue([
      { alias: "Diego", slot: "2026-11-25T18:30:00Z", captured_at: "2026-11-25T18:30:40Z", tier: "EMERALD", rank: "II", lp: 74, rank_value: 2374 },
      { alias: "Diego", slot: "2026-11-25T19:00:00Z", captured_at: "2026-11-25T19:00:40Z", tier: "EMERALD", rank: "II", lp: 52, rank_value: 2352 },
      { alias: "Meeex", slot: "2026-11-25T19:00:00Z", captured_at: "2026-11-25T19:00:41Z", tier: "EMERALD", rank: "III", lp: 89, rank_value: 2289 },
    ])
    const { GET } = await import("./route")
    const res = await GET(req("?hours=24"))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.hours).toBe(24)
    expect(body.players.map((p: { alias: string }) => p.alias)).toEqual(["Diego", "Meeex"])
    expect(body.players[0].points[1]).toEqual({ slot: "2026-11-25T19:00:00.000Z", capturedAt: "2026-11-25T19:00:40.000Z", tier: "EMERALD", rank: "II", lp: 52, rankValue: 2352 })
    // Ventana recortada al inicio del torneo (23-nov) y hasta ahora.
    const [from, to] = sqlMock.mock.calls[0].slice(1)
    expect(new Date(to as string).toISOString()).toBe("2026-11-25T19:10:00.000Z")
    expect(new Date(from as string).toISOString()).toBe("2026-11-24T19:10:00.000Z")
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("sin la tabla de capturas responde vacío (la vista diaria sigue funcionando)", async () => {
    vi.setSystemTime(new Date("2026-11-26T12:00:00Z"))
    sqlMock.mockRejectedValue(Object.assign(new Error("relation does not exist"), { code: "42P01" }))
    const { GET } = await import("./route")
    const res = await GET(req("?hours=48"))
    expect(res.status).toBe(200)
    expect((await res.json()).players).toEqual([])
  })

  it("500 genérico ante error de base de datos", async () => {
    vi.setSystemTime(new Date("2026-11-27T12:00:00Z"))
    sqlMock.mockRejectedValue(new Error("postgres://usuario:clave@host"))
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { GET } = await import("./route")
    const res = await GET(req())
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain("clave")
  })
})
