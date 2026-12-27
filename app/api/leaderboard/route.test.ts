import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

const fetchSoloQ = vi.fn()
// Ciclo 9: el rango sale de Neon (participant_live_status); nunca de Riot por visita.
vi.mock("@/lib/liveStatus", () => ({
  getStoredSoloQ: (...args: unknown[]) => fetchSoloQ(...args),
  getStoredActiveGame: async () => null,
}))

function route(q: string) {
  if (q.includes("FROM participants\n") || q.includes("FROM participants\r\n")) return "participants"
  // RF-01 (ciclo 10): reemplaza al snapshot de hoy (se sobrescribía cada 30 min y la tendencia daba 0).
  if (q.includes("FROM rank_snapshot_captures")) return "trend"
  // RF-82: totales por posición (GROUP BY) y últimas 10 partidas (ROW_NUMBER).
  if (q.includes("FROM match_participants") && q.includes("GROUP BY mp.participant_id, mp.team_position")) return "matches"
  if (q.includes("FROM match_participants") && q.includes("ROW_NUMBER()")) return "recent"
  if (q.includes("FROM rank_snapshots")) return "snapshots"
  return "unknown"
}

describe("GET /api/leaderboard", () => {
  beforeEach(() => {
    sqlMock.mockReset()
    fetchSoloQ.mockReset()
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })))
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-11-25T12:00:00-03:00"))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("con 0 participantes devuelve []", async () => {
    sqlMock.mockResolvedValue([])
    const { GET } = await import("./route")
    expect(await (await GET()).json()).toEqual([])
  })

  it("victorias/derrotas del torneo salen de match_participants (no de Riot) y filtra por periodo", async () => {
    sqlMock.mockImplementation((strings: TemplateStringsArray) => {
      const kind = route(strings.join("?"))
      if (kind === "participants") return Promise.resolve([{ id: "p-ana", gameName: "Ana", tagLine: "LAS", alias: "Ana", twitch: "", puuid: null }])
      if (kind === "matches") {
        // Partidas: MIDDLE gana, MIDDLE pierde, TOP gana (de la más reciente a la más antigua).
        return Promise.resolve([
          { participant_id: "p-ana", team_position: "MIDDLE", games: 2, wins: 1, last_ts: "3000" },
          { participant_id: "p-ana", team_position: "TOP", games: 1, wins: 1, last_ts: "1000" },
        ])
      }
      if (kind === "recent") {
        return Promise.resolve([
          { participant_id: "p-ana", win: true },
          { participant_id: "p-ana", win: false },
          { participant_id: "p-ana", win: true },
        ])
      }
      return Promise.resolve([])
    })
    fetchSoloQ.mockResolvedValue({ puuid: "", riotId: "Ana#LAS", soloQ: { tier: "GOLD", rank: "I", lp: 10, wins: 200, losses: 180 } })

    const { GET } = await import("./route")
    const [row] = await (await GET()).json()
    expect(row.tournament).toEqual({ games: 3, wins: 2, losses: 1 })
    expect(row.data.soloQ.wins).toBe(200) // dato de Riot intacto, etiquetado aparte
    expect(row.streak).toEqual([true, false, true])
    expect(row.role).toBe("MIDDLE")
    expect(row.lpToday).toBeNull()

    const calls = sqlMock.mock.calls.map((c) => ({ kind: route((c[0] as TemplateStringsArray).join("?")), values: c.slice(1) }))
    expect(calls.find((c) => c.kind === "matches")!.values).toEqual([
      Date.parse("2026-11-23T00:00:00-03:00"),
      Date.parse("2026-12-01T00:00:00-03:00"),
    ])
    expect(calls.find((c) => c.kind === "recent")!.values).toEqual([
      Date.parse("2026-11-23T00:00:00-03:00"),
      Date.parse("2026-12-01T00:00:00-03:00"),
      10,
    ])
    expect(calls.find((c) => c.kind === "snapshots")!.values).toEqual(["2026-11-23", "2026-11-30"])
  })

  it("RF-01: tendencia = rango actual − captura más próxima a hace 24 h, con su hora real de lectura", async () => {
    const since = "2026-11-24T14:58:00.000Z"
    sqlMock.mockImplementation((strings: TemplateStringsArray) => {
      const kind = route(strings.join("?"))
      const p = (id: string, gameName: string) => ({ id, gameName, tagLine: "LAS", alias: gameName, twitch: "", puuid: null })
      if (kind === "participants") return Promise.resolve([p("a", "Sube"), p("b", "Igual"), p("c", "SinHistoria")])
      if (kind === "trend") {
        return Promise.resolve([
          { participant_id: "a", rank_value: 1590, captured_at: new Date(since) }, // GOLD I 0 = 1600
          { participant_id: "b", rank_value: 1610, captured_at: since },
        ])
      }
      return Promise.resolve([])
    })
    fetchSoloQ.mockResolvedValue({ puuid: "", riotId: "x", soloQ: { tier: "GOLD", rank: "I", lp: 10, wins: 1, losses: 1 }, rankCheckedAt: "2026-11-25T14:50:00.000Z" })
    const { GET } = await import("./route")
    const rows = await (await GET()).json()
    const byAlias = Object.fromEntries(rows.map((r: { base: { alias: string }; lpToday: number | null; lpTrendSince: string | null }) => [r.base.alias, [r.lpToday, r.lpTrendSince]]))
    expect(byAlias).toEqual({ Sube: [20, since], Igual: [0, since], SinHistoria: [null, null] })
    const call = sqlMock.mock.calls.find((c) => route((c[0] as TemplateStringsArray).join("?")) === "trend")!
    // Ventana: 24 h + 6 h de margen, recortada al periodo; objetivo: hace 24 h exactas.
    expect(call.slice(2)).toEqual(["2026-11-24T09:00:00.000Z", "2026-11-25T15:00:00.000Z", "2026-11-24T15:00:00.000Z"])
  })
})
