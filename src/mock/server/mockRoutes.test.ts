import { NextRequest } from "next/server"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { generateDataset } from "../../../mocks/generate"
import type { MockDataset } from "../../../mocks/types"

/**
 * RF-84/88/89 — Las rutas REALES de la API funcionan sobre la capa simulada (sql en memoria +
 * fetch de Riot/Twitch simulado), con la lógica de negocio real. Sin red ni base de datos.
 */
vi.mock("@/lib/db", async () => {
  const { createMockSql } = await import("./sql")
  return { default: createMockSql() }
})

let ds: MockDataset
let store: typeof import("./store")
let fetchMod: typeof import("./fetchInterceptor")
let sqlMod: typeof import("./sql")
const DAY = 86_400_000

async function setNow(ms: number) {
  vi.setSystemTime(ms)
  store.setSimNow(ms, true)
}

async function json(res: Response) {
  expect(res.status).toBe(200)
  return res.json()
}

beforeAll(async () => {
  ds = generateDataset()
  vi.stubEnv("NEXT_PUBLIC_EVENT_NAME", ds.event.name)
  vi.stubEnv("NEXT_PUBLIC_EVENT_START", ds.event.start)
  vi.stubEnv("NEXT_PUBLIC_EVENT_END", ds.event.end)
  vi.useFakeTimers({ toFake: ["Date"] })
  store = await import("./store")
  fetchMod = await import("./fetchInterceptor")
  sqlMod = await import("./sql")
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const res = await fetchMod.mockFetchResponse(input)
    if (res === "passthrough") throw new Error("sin red en pruebas")
    return res
  })
})

afterAll(() => {
  store.setWorldForTests(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

beforeEach(async () => {
  store.setWorldForTests(ds)
  await setNow(Date.parse(ds.event.end) + DAY)
})

describe("rutas reales sobre la simulación", () => {
  it("todas las rutas públicas responden 200 con datos ficticios", async () => {
    const routes: [string, () => Promise<Response>][] = [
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
      ["player/history", async () => (await import("../../../app/api/player/history/route")).GET(new NextRequest("http://x/api/player/history?gameName=AuroraBoreal&tagLine=SIM"))],
      ["participants/detail", async () => (await import("../../../app/api/participants/detail/route")).GET(new NextRequest("http://x/api/participants/detail?gameName=AuroraBoreal&tagLine=SIM"))],
      ["player/champions", async () => (await import("../../../app/api/player/champions/route")).GET(new NextRequest("http://x/api/player/champions?gameName=AuroraBoreal&tagLine=SIM"))],
      ["player/records", async () => (await import("../../../app/api/player/records/route")).GET(new NextRequest("http://x/api/player/records?gameName=AuroraBoreal&tagLine=SIM"))],
      ["player", async () => (await import("../../../app/api/player/route")).GET(new NextRequest("http://x/api/player?gameName=AuroraBoreal&tagLine=SIM"))],
    ]
    for (const [name, run] of routes) {
      const res = await run()
      expect(res.status, name).toBe(200)
    }
  }, 60_000)

  it("RF-C6-04: Mejor KDA exige al menos 100 partidas (99 no, 100 y 101 sí) y empata con el escenario kdaTie", async () => {
    const { GET } = await import("../../../app/api/challenges/route")
    const normal = await json(await GET())
    expect(normal.kda[0].alias).toBe("Kraken Azul")
    expect(normal.kda.some((s: { alias: string }) => s.alias === "Umbral 101")).toBe(true)
    expect(normal.kda.some((s: { alias: string }) => s.alias === "Umbral 100")).toBe(true)
    expect(normal.kda.some((s: { alias: string }) => s.alias === "Umbral 99")).toBe(false)
    store.world().state.overlays = ["kdaTie"]
    const tie = await json(await GET())
    expect(tie.kda[0].tied && tie.kda[1].tied).toBe(true)
    expect(tie.kda[1].position).toBe(1)
  })

  it("empates de Mejor Racha y El Constante con sus escenarios", async () => {
    const { GET } = await import("../../../app/api/challenges/route")
    const normal = await json(await GET())
    expect(normal.streak[0]).toMatchObject({ alias: "Racha Dorada", value: 14, tied: false })
    expect(normal.constant[0]).toMatchObject({ alias: "Constante Eterno", value: 31, tied: false })
    store.world().state.overlays = ["streakTie", "constantTie"]
    const tie = await json(await GET())
    expect(tie.streak.slice(0, 2).map((s: { position: number }) => s.position)).toEqual([1, 1])
    expect(tie.constant.slice(0, 2).map((s: { position: number }) => s.position)).toEqual([1, 1])
  })

  it("RF-C6-03: Especialista sin mínimo: OTP 49, 50 y 51 y el jugador variado compiten por victorias", async () => {
    await setNow(Date.parse(ds.event.end) + DAY)
    const { GET } = await import("../../../app/api/challenges/route")
    const body = await json(await GET())
    const inBoard = (alias: string) => body.specialist.some((s: { alias: string }) => s.alias === alias)
    expect(inBoard("OTP 49")).toBe(true)
    expect(inBoard("OTP 50")).toBe(true)
    expect(inBoard("OTP 51")).toBe(true)
    expect(inBoard("Variado 130")).toBe(true)
    expect(body).not.toHaveProperty("specialistPending")
    const otp49 = body.players.find((p: { alias: string }) => p.alias === "OTP 49")
    expect(otp49.specialist).toMatchObject({ championName: "Yasuo", games: 49 })
    const variado = body.players.find((p: { alias: string }) => p.alias === "Variado 130")
    expect(variado.games).toBe(130)
    expect(variado.specialist.games).toBeLessThan(50)
  })

  it("RF-126/RF-123: las partidas iniciadas durante suspensiones múltiples y superpuestas no cuentan", async () => {
    await setNow(Date.parse(ds.event.end) + DAY)
    const p = ds.participants.find((x) => x.alias === "Suspensión Múltiple")!
    const periods = ds.sanctions.filter((x) => x.participantId === p.id && x.kind === "suspension").map((x) => [Date.parse(x.startsAt!), Date.parse(x.endsAt!)])
    expect(periods).toHaveLength(3)
    const all = ds.matches.filter((m) => m.participantId === p.id && m.gameDuration >= 300)
    const during = all.filter((m) => periods.some(([a, b]) => m.gameStartTimestamp >= a && m.gameStartTimestamp < b))
    expect(during.length).toBeGreaterThan(0)
    expect(all.some((m) => m.gameStartTimestamp < periods[0][0])).toBe(true) // antes
    expect(all.some((m) => m.gameStartTimestamp >= periods[2][1])).toBe(true) // después
    const { GET } = await import("../../../app/api/challenges/route")
    const body = await json(await GET())
    const stats = body.players.find((x: { alias: string }) => x.alias === "Suspensión Múltiple")
    expect(stats.games).toBe(all.length - during.length)
    expect(stats.wins).toBe(all.filter((m) => m.win).length - during.filter((m) => m.win).length)
    // El ranking general descuenta las mismas partidas.
    const lb = await import("../../../app/api/leaderboard/route")
    const rows = await json(await lb.GET())
    const row = rows.find((r: { base: { alias: string } }) => r.base.alias === "Suspensión Múltiple")
    expect(row.tournament.games).toBe(stats.games)
    expect(JSON.stringify(body)).not.toContain("Simulación RF-123")
  })

  it("RF-118: la asignación central excluye al campeón general de las demás categorías (datos simulados)", async () => {
    await setNow(Date.parse(ds.event.end) + DAY)
    const { GET } = await import("../../../app/api/challenges/route")
    const lb = await import("../../../app/api/leaderboard/route")
    const data = await json(await GET())
    const rows = await json(await lb.GET())
    const { allocatePrizes, rankingEntries } = await import("@/lib/prizeAllocation")
    const { isPrizeEligible, leaderboardAdminFlags } = await import("@/lib/eligibility")
    const { getEventConfig } = await import("@/constants/events")
    const { riotIdKey } = await import("@/lib/challenges")
    type Row = { base: { alias: string; gameName: string; tagLine: string; competitionStatus?: string; prizeEligible?: boolean; twitch?: string }; data: { soloQ: { tier: string; rank: string; lp: number } | null }; tournament: { games: number; wins: number } }
    const ranking = rankingEntries(rows as Row[], data.players, (r) => isPrizeEligible(leaderboardAdminFlags(r.base)), (r) => riotIdKey(r.base.gameName, r.base.tagLine))
    const alloc = allocatePrizes({ ranking, challenges: data, cfg: getEventConfig(), nowMs: Date.now() })
    const champion = alloc.categories.champion.winners[0]
    expect(champion.alias).toBe("Aurora Boreal")
    // Aurora lidera Especialista en estadísticas, pero el premio corresponde al siguiente elegible.
    expect(data.specialist[0].alias).toBe("Aurora Boreal")
    expect(alloc.categories.specialist.winners.map((w) => w.alias)).not.toContain("Aurora Boreal")
    expect(alloc.categories.specialist.excluded.get(champion.key)).toBe("champion")
  })

  it("RF-126: escenarios de límites exactos del periodo [inicio, fin exclusivo)", async () => {
    const { applyScenario } = await import("./scenarios")
    const { getEventConfig, getEventPhase } = await import("@/constants/events")
    const cfg = getEventConfig()
    const phaseAt = (id: string) => {
      expect(applyScenario(id)).toBe(true)
      return getEventPhase(store.simNow(), cfg)
    }
    expect(phaseAt("periodStart")).toBe("active")
    expect(phaseAt("periodLastMinute")).toBe("active")
    expect(phaseAt("periodEnd")).toBe("finished")
    expect(applyScenario("allocation")).toBe(true)
    store.resetWorld(ds)
  })

  it("la fecha simulada oculta partidas futuras y no ingeridas", async () => {
    const { GET } = await import("../../../app/api/challenges/route")
    await setNow(Date.parse(ds.event.start) - DAY)
    const before = await json(await GET())
    expect(before.players.every((p: { games: number }) => p.games === 0)).toBe(true)
    await setNow(Date.parse(ds.event.start) + 10 * DAY)
    const mid = await json(await GET())
    const games = (b: { players: { alias: string; games: number }[] }) => b.players.find((p) => p.alias === "Aurora Boreal")!.games
    await setNow(Date.parse(ds.event.end) + DAY)
    expect(games(mid)).toBeLessThan(games(await json(await GET())))
    // Partidas de los días 10–12 de Hierro Nocturno: aún no ingeridas el día 11.
    await setNow(Date.parse(ds.event.start) + 10 * DAY + 20 * 3_600_000)
    const visible = store.visibleMatches().filter((m) => m.tags.includes("retroactive"))
    expect(visible).toHaveLength(0)
  })

  it("las operaciones administrativas cambian solo la copia en memoria y se restablecen", async () => {
    const id = ds.participants[0].id
    store.setParticipantActive(id, false)
    store.setCompetitionStatus(ds.participants[1].id, "disqualified")
    expect(ds.participants[0].active).toBe(true)
    const { GET } = await import("../../../app/api/participants/route")
    // RF-126: 20 perfiles originales + 5 del ciclo 5.
    expect((await json(await GET())).length).toBe(24)
    store.resetWorld(ds)
    expect((await json(await GET())).length).toBe(25)
  })

  it("las escrituras reales, consultas desconocidas y el escenario de errores fallan cerrado", () => {
    expect(() => sqlMod.runMockQuery(["INSERT INTO rank_snapshots (a) VALUES (", ")"], [1])).toThrow(/bloqueada/)
    expect(() => sqlMod.runMockQuery(["DROP TABLE participants"], [])).toThrow(/bloqueada/)
    expect(() => sqlMod.runMockQuery(["SELECT secret FROM otra_tabla"], [])).toThrow(/no simulada/)
    store.world().state.apiErrors = true
    expect(() => sqlMod.runMockQuery(["SELECT id FROM participants WHERE LOWER(game_name) = LOWER(", ")"], ["x"])).toThrow(/simulado/)
  })
})

describe("RF-92 participantes no elegibles en premios", () => {
  type Row = { base: { alias: string; gameName: string; competitionStatus?: string; prizeEligible?: boolean; twitch: string } }
  type Standing = { alias: string }
  const aliases = (list: Standing[]) => list.map((s) => s.alias)

  async function leaderboard(): Promise<Row[]> {
    const { GET } = await import("../../../app/api/leaderboard/route")
    return json(await GET())
  }

  it("el descalificado queda fuera de las seis categorías aunque lidere KDA, racha o ranking", async () => {
    const { prizeEligibleRows } = await import("@/lib/eligibility")
    const rows = await leaderboard()
    const dq = rows.find((r) => r.base.alias === "Descalificado")!
    expect(dq.base).toMatchObject({ competitionStatus: "disqualified", prizeEligible: false })
    expect(aliases(prizeEligibleRows(rows).map((r) => r.base))).not.toContain("Descalificado")
    const { GET } = await import("../../../app/api/challenges/route")
    const body = await json(await GET())
    for (const cat of ["specialist", "kda", "streak", "constant"]) {
      expect(aliases(body[cat]), cat).not.toContain("Descalificado")
      expect(aliases(body[cat]), cat).not.toContain("Retirado Tardío")
      expect(aliases(body[cat]), cat).not.toContain("Retirada Temprana")
    }
    // Sus estadísticas se conservan (historial e información).
    expect(body.players.find((p: { alias: string }) => p.alias === "Descalificado").games).toBeGreaterThan(100)
  })

  it("cambiar el estado desde la administración simulada excluye al líder; restablecer lo devuelve", async () => {
    const { prizeEligibleRows } = await import("@/lib/eligibility")
    const leader = prizeEligibleRows(await leaderboard())[0].base.alias
    const p = store.world().participants.find((x) => x.alias === leader)!
    store.setPrizeEligible(p.id, false)
    const after = prizeEligibleRows(await leaderboard())
    expect(aliases(after.map((r) => r.base))).not.toContain(leader)
    const { GET } = await import("../../../app/api/challenges/route")
    expect(aliases((await json(await GET())).specialist)).not.toContain(leader)
    store.setPrizeEligible(p.id, true)
    store.setCompetitionStatus(p.id, "suspended")
    // Suspendido: sin definición administrativa → conserva la elegibilidad.
    expect(prizeEligibleRows(await leaderboard())[0].base.alias).toBe(leader)
    store.resetWorld(ds)
    expect(prizeEligibleRows(await leaderboard())[0].base.alias).toBe(leader)
  })
})

describe("RF-75 sincronización individual en simulación", () => {
  async function sync(gameName: string) {
    const { GET } = await import("../../../app/api/player/history/route")
    return (await json(await GET(new NextRequest(`http://x/api/player/history?gameName=${gameName}&tagLine=SIM`)))).sync
  }

  it("estados reproducibles según la fecha simulada", async () => {
    await setNow(Date.parse(ds.event.start) + 11 * DAY + 12 * 3_600_000)
    expect(await sync("HierroNocturno")).toMatchObject({ source: "registro", lastError: "detail_pending", stale: true })
    expect(await sync("AuroraBoreal")).toMatchObject({ source: "registro", lastError: null, stale: false })
    await setNow(Date.parse(ds.event.end) + DAY)
    const umbral = await sync("Umbral100")
    expect(umbral).toMatchObject({ lastError: "list_failed", stale: true })
    expect(umbral.lastSuccessMs).toBeLessThan(umbral.lastAttemptMs)
    // Coherencia: el último éxito no es anterior a la última partida ya registrada.
    expect(umbral.lastSuccessMs).toBeGreaterThanOrEqual(umbral.lastMatchMs)
    expect(await sync("RecienLlegado")).toMatchObject({ lastSuccessMs: null, lastError: "puuid_unresolved", lastMatchMs: null })
    expect(await sync("HierroNocturno")).toMatchObject({ lastError: null, stale: false })
  })

  it("antes de la primera ejecución no hay registros", async () => {
    await setNow(Date.parse(ds.event.start) - DAY)
    expect((await sync("AuroraBoreal")).source).toBe("none")
  })
})

describe("fetch simulado", () => {
  it("bloquea hosts externos (incluida la base de datos) y responde Riot/Twitch localmente", async () => {
    await expect(fetchMod.mockFetchResponse("https://ep-real-123.neon.tech/sql")).rejects.toThrow(/bloqueado/)
    await expect(fetchMod.mockFetchResponse("https://example.com/")).rejects.toThrow(/bloqueado/)
    expect(await fetchMod.mockFetchResponse("http://localhost:3101/api/x")).toBe("passthrough")
    const acc = (await fetchMod.mockFetchResponse("https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/AuroraBoreal/SIM")) as Response
    expect((await acc.json()).puuid).toBe(ds.participants[0].puuid)
    const missing = (await fetchMod.mockFetchResponse("https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Nadie/XYZ")) as Response
    expect(missing.status).toBe(404)
    const spectator = (await fetchMod.mockFetchResponse(`https://kr.api.riotgames.com/lol/spectator/v5/active-games/by-summoner/${ds.participants[0].puuid}`)) as Response
    expect(spectator.status).toBe(404)
    const streams = (await fetchMod.mockFetchResponse("https://api.twitch.tv/helix/streams?user_login=sim_auroraboreal")) as Response
    expect((await streams.json()).data).toHaveLength(1)
  })

  it("con 'Errores de API' Riot y Twitch responden 503", async () => {
    store.world().state.apiErrors = true
    const res = (await fetchMod.mockFetchResponse("https://api.twitch.tv/helix/streams?user_login=sim_auroraboreal")) as Response
    expect(res.status).toBe(503)
  })
})
