import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

const START = new Date("2026-11-23T00:00:00-03:00").getTime()
const END = new Date("2026-12-01T00:00:00-03:00").getTime()
const IN_EVENT = START + 3 * 3_600_000

type Row = Record<string, unknown>

function respond(rows: Row[], draws: Row[] | Error = [], suspensions: Row[] | Error = []) {
  sqlMock.mockImplementation((strings: TemplateStringsArray) => {
    const q = strings.join("?")
    if (q.includes("FROM prize_draws")) return draws instanceof Error ? Promise.reject(draws) : Promise.resolve(draws)
    if (q.includes("FROM participant_sanctions")) return suspensions instanceof Error ? Promise.reject(suspensions) : Promise.resolve(suspensions)
    // RF-C6-14: sin cierre registrado (la ruta consulta su estado después del fin del torneo).
    if (q.includes("FROM tournament_closures")) return Promise.resolve([])
    return Promise.resolve(rows)
  })
}

const row = (alias: string, extra: Row = {}): Row => ({
  alias, game_name: alias, tag_line: "T", region: "LA2", twitch_username: null, competition_status: null, prize_eligible: null,
  match_id: `TST1_${alias}`, game_start_timestamp: String(IN_EVENT), game_duration: 1800, champion_name: "Ahri",
  win: true, kills: 5, deaths: 0, assists: 5, ...extra,
})

describe("GET /api/challenges", () => {
  beforeEach(() => {
    sqlMock.mockReset()
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("filtra por el periodo del torneo, calcula las seis clasificaciones y no consulta Riot", async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    respond([
      row("Ana", { region: "EUW1" }),
      { ...row("Bob"), match_id: null, game_start_timestamp: null, win: null, kills: null, deaths: null, assists: null, game_duration: null, champion_name: null },
    ])
    const { GET } = await import("./route")
    const res = await GET()
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.players).toHaveLength(2)
    expect(body.streak).toHaveLength(1)
    // RF-C6-03: sin mínimo de partidas con el campeón: con 1 victoria ya compite en Especialista.
    expect(body.specialist).toHaveLength(1)
    expect(body.specialist[0]).toMatchObject({ alias: "Ana", value: 1, position: 1 })
    expect(body).not.toHaveProperty("specialistPending")
    expect(body.streak[0]).toMatchObject({ alias: "Ana", value: 1, position: 1, region: "EUW1" })
    expect(body.kda).toHaveLength(0) // requiere al menos 100 partidas
    expect(body.kdaPending[0]).toMatchObject({ alias: "Ana", games: 1, remaining: 99, perfectGames: 1 })
    expect(body.kdaMinGames).toBe(100)
    // La consulta de partidas (puede no ser la primera: también se consulta el estado del cierre).
    const [strings, ...values] = sqlMock.mock.calls.find((c) => (c[0] as TemplateStringsArray).join("?").includes("LEFT JOIN match_participants")) as [TemplateStringsArray, ...unknown[]]
    expect(strings.join("?")).toContain("game_start_timestamp >=")
    expect(strings.join("?")).toContain("WHERE p.active = true")
    expect(values).toEqual([START, END])
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(body.closure).toEqual({ status: "open", approvedAt: null, pool: null })
  })

  it("excluye de las clasificaciones con premio a retirados, descalificados y sin derecho a premios (auditoría #1)", async () => {
    respond([
      row("Activa"),
      row("Retirada", { twitch_username: "RETIRADO", match_id: "TST1_2" }),
      row("Descalificada", { competition_status: "disqualified", match_id: "TST1_3" }),
      row("SinPremio", { prize_eligible: "false", match_id: "TST1_4" }),
    ])
    const { GET } = await import("./route")
    const body = await (await GET()).json()
    for (const list of [body.specialist, body.streak, body.constant]) {
      expect(list.map((s: { alias: string }) => s.alias)).toEqual(["Activa"])
    }
    expect(body.players).toHaveLength(4) // siguen viendo su rendimiento
  })

  it("RF-123: excluye las partidas iniciadas durante una suspensión y no expone el motivo", async () => {
    respond(
      [
        { ...row("Ana"), participant_id: "p-ana", match_id: "TST1_1", game_start_timestamp: String(IN_EVENT) },
        { ...row("Ana"), participant_id: "p-ana", match_id: "TST1_2", game_start_timestamp: String(IN_EVENT + 2 * 3_600_000) },
        { ...row("Ana"), participant_id: "p-ana", match_id: "TST1_3", game_start_timestamp: String(IN_EVENT + 5 * 3_600_000) },
      ],
      [],
      [{ participant_id: "p-ana", starts_at: new Date(IN_EVENT + 3_600_000).toISOString(), ends_at: new Date(IN_EVENT + 4 * 3_600_000).toISOString() }],
    )
    const { GET } = await import("./route")
    const body = await (await GET()).json()
    expect(body.players[0]).toMatchObject({ games: 2, wins: 2 })
    const sanctionsQuery = sqlMock.mock.calls.map((c) => (c[0] as TemplateStringsArray).join("?")).find((q) => q.includes("participant_sanctions"))
    expect(sanctionsQuery).toContain("kind = 'suspension'")
    expect(sanctionsQuery).not.toContain("reason")
    expect(JSON.stringify(body)).not.toContain("p-ana")
  })

  it("sin la tabla participant_sanctions (migración no aplicada) no excluye nada", async () => {
    respond([row("Ana")], [], Object.assign(new Error("no existe"), { code: "42P01" }))
    const { GET } = await import("./route")
    const res = await GET()
    expect(res.status).toBe(200)
    expect((await res.json()).players[0].games).toBe(1)
  })

  it("incluye el sorteo de El Constante registrado (su validez la decide la asignación central)", async () => {
    const day2 = IN_EVENT + 86_400_000
    respond(
      [
        ...[0, 1, 2].map((i) => row("Ana", { match_id: `TST1_a${i}`, game_start_timestamp: IN_EVENT + i * 3_600_000 })),
        ...[0, 1, 2].map((i) => row("Bea", { match_id: `TST1_b${i}`, game_start_timestamp: day2 + i * 3_600_000 })),
      ],
      [{
        category: "constant", candidates: [{ gameName: "Ana", tagLine: "T", alias: "Ana" }, { gameName: "Bea", tagLine: "T", alias: "Bea" }],
        winner_game_name: "Bea", winner_tag_line: "T", method: "SHA-256", verification: "semilla pública", drawn_at: "2026-12-01T12:00:00Z",
      }],
    )
    const { GET } = await import("./route")
    const body = await (await GET()).json()
    expect(body.constant.map((s: { position: number }) => s.position)).toEqual([1, 1])
    expect(body.constantDraw).toMatchObject({ winnerKey: "bea#t", method: "SHA-256" })
  })

  it("sin la tabla prize_draws (migración no aplicada) responde igual, sin sorteo", async () => {
    respond([row("Ana")], Object.assign(new Error('relation "prize_draws" does not exist'), { code: "42P01" }))
    const { GET } = await import("./route")
    const res = await GET()
    expect(res.status).toBe(200)
    expect((await res.json()).constantDraw).toBeNull()
  })

  it("responde 500 genérico ante error de base de datos", async () => {
    sqlMock.mockRejectedValue(new Error("connection string secreta"))
    const { GET } = await import("./route")
    const res = await GET()
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain("secreta")
  })
})
