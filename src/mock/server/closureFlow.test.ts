import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { generateDataset } from "../../../mocks/generate"
import type { MockDataset } from "../../../mocks/types"

/**
 * RF-C6-14 / RF-C6-15 — Flujo completo del cierre sobre la simulación (rutas reales, sql en memoria y
 * Riot simulado; sin red ni base de datos): captura con dos lecturas, revisión administrativa,
 * aprobación, resultados persistidos e inmutabilidad posterior.
 */
vi.mock("@/lib/db", async () => {
  const { createMockSql } = await import("./sql")
  return { default: createMockSql() }
})

let ds: MockDataset
let store: typeof import("./store")
let fetchMod: typeof import("./fetchInterceptor")
let service: typeof import("@/lib/closure/service")
let closureStore: typeof import("./closureStore")
let riotClient: typeof import("@/lib/ingest/riotClient")
let events: typeof import("@/constants/events")
const HOUR = 3_600_000
const MIN = 60_000
const urls: string[] = []
/** PUUID que el Riot simulado muestra jugando una partida iniciada después del cierre. */
let playingAfterClose: string | null = null

async function setNow(ms: number) {
  vi.setSystemTime(ms)
  store.setSimNow(ms, true)
}

const repo = () => closureStore.mockClosureRepository()
const cfg = () => events.getEventConfig()
const client = () => riotClient.createRiotClient({ deadlineMs: Number.MAX_SAFE_INTEGER, minIntervalMs: 0, state: { lastRequestAt: 0 } })
const capture = () => service.runCapture({ repo: repo(), cfg: cfg(), client: client() })

async function getJson(path: "leaderboard" | "challenges") {
  const mod = path === "leaderboard" ? await import("../../../app/api/leaderboard/route") : await import("../../../app/api/challenges/route")
  const res = await mod.GET()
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
  service = await import("@/lib/closure/service")
  closureStore = await import("./closureStore")
  riotClient = await import("@/lib/ingest/riotClient")
  events = await import("@/constants/events")
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input)
    urls.push(url)
    if (playingAfterClose && url.includes(`/spectator/v5/active-games/by-summoner/${encodeURIComponent(playingAfterClose)}`)) {
      return new Response(JSON.stringify({ gameQueueConfigId: 420, gameStartTime: Date.parse(ds.event.end) + 30 * MIN }), { status: 200 })
    }
    const res = await fetchMod.mockFetchResponse(input)
    if (res === "passthrough") throw new Error("sin red en pruebas")
    return res
  })
})

afterAll(() => {
  service.setClosureRepositoryForTests(undefined)
  store.setWorldForTests(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

beforeEach(async () => {
  store.setWorldForTests(ds)
  service.setClosureRepositoryForTests(closureStore.mockClosureRepository())
  playingAfterClose = null
  urls.length = 0
  await setNow(Date.parse(ds.event.end) + 2 * HOUR)
})

describe("RF-C6-14 / RF-C6-15 — cierre del torneo (simulación)", () => {
  it("antes del fin no se puede capturar; sin captura los resultados siguen abiertos", async () => {
    await setNow(Date.parse(ds.event.end) - MIN)
    await expect(capture()).rejects.toMatchObject({ status: 409 })
    await setNow(Date.parse(ds.event.end) + 2 * HOUR)
    expect((await getJson("challenges")).closure).toEqual({ status: "open", approvedAt: null, pool: null })
  })

  it("captura en dos lecturas → rango definitivo; aprobación persiste ganadores y congela ranking y estadísticas", async () => {
    const active = store.world().participants.filter((p) => p.active).length
    const first = await capture()
    expect(first.status).toBe("capturing")
    expect(first.counts.observed).toBe(active)
    expect((await getJson("challenges")).closure.status).toBe("capturing")

    // Repetir de inmediato no confirma (falta el intervalo) ni duplica nada.
    expect((await capture()).counts.observed).toBe(active)

    await setNow(Date.now() + 11 * MIN)
    const second = await capture()
    expect(second.status).toBe("captured")
    expect(second.counts.captured).toBe(active)
    expect(second.pending).toEqual([])

    // Con la captura completa, el ranking usa el rango capturado y ya no consulta Riot.
    urls.length = 0
    const capturedBoard = await getJson("leaderboard")
    expect(urls.filter((u) => u.includes("/league/v4/") || u.includes("/spectator/"))).toEqual([])
    expect(capturedBoard.every((r: { inGame: boolean }) => r.inGame === false)).toBe(true)

    // RF-C7-05: el pozo congelado al inicio (simulación en memoria) es el que usa el cierre, aunque
    // después cambien los participantes confirmados.
    const opsStore = await import("./opsStore")
    const poolMod = await import("@/lib/ops/pool")
    const frozen = await poolMod.freezePool({ repo: opsStore.mockOpsRepository(), cfg: cfg(), actor: "Organización", nowMs: Date.now() })
    const closurePool = await poolMod.resolveClosurePool(cfg(), opsStore.mockOpsRepository())
    expect(closurePool).toEqual({ participants: frozen.pool.participants, basis: "frozen" })
    const approved = await service.approveClosure({ repo: repo(), cfg: cfg(), actor: "Organización", pool: closurePool })
    expect(approved.alreadyApproved).toBe(false)
    const payload = approved.results.payload
    expect(payload.pool).toMatchObject({ participants: frozen.pool.participants, basis: "frozen", total: frozen.pool.total })
    expect(payload.categories.map((c) => c.id)).toEqual(["champion", "runner_up", "constant", "streak", "specialist", "kda"])
    expect(payload.assigned + payload.pending).toBe(payload.pool.total)
    expect(payload.categories.find((c) => c.id === "champion")?.status).toBe("assigned")
    expect(payload.leaderboard).toEqual(capturedBoard)

    const challenges = await getJson("challenges")
    expect(challenges.closure).toMatchObject({ status: "approved", pool: { participants: payload.pool.participants } })
    const board = await getJson("leaderboard")
    expect(board).toEqual(payload.leaderboard)

    // Después de aprobar nada cambia: ni el reloj, ni cambios administrativos, ni nuevas capturas.
    await setNow(Date.now() + 3 * 24 * HOUR)
    store.setCompetitionStatus(store.world().participants[0].id, "disqualified")
    expect(await getJson("leaderboard")).toEqual(board)
    const again = await getJson("challenges")
    expect({ ...again, generatedAt: null }).toEqual({ ...challenges, generatedAt: null })
    await expect(capture()).rejects.toMatchObject({ status: 409 })

    // Aprobar de nuevo devuelve los mismos resultados (idempotente).
    const repeat = await service.approveClosure({ repo: repo(), cfg: cfg(), actor: "Otra persona" })
    expect(repeat.alreadyApproved).toBe(true)
    expect(repeat.results.payloadHash).toBe(approved.results.payloadHash)
  })

  it("quien juega después del cierre queda en revisión; la aprobación espera la resolución con evidencia", async () => {
    const target = store.world().participants.find((p) => p.active)!
    playingAfterClose = target.puuid
    await capture()
    await setNow(Date.now() + 11 * MIN)
    const r = await capture()
    expect(r.status).toBe("capturing")
    expect(r.pending).toEqual([expect.objectContaining({ gameName: target.gameName, status: "needs_review" })])

    await expect(service.approveClosure({ repo: repo(), cfg: cfg(), actor: "Organización" })).rejects.toMatchObject({ status: 409 })
    // Sin evidencia suficiente no se acepta; con datos inválidos tampoco.
    const solo = { tier: "GOLD", rank: "II", lp: 40, wins: 10, losses: 9 }
    await expect(service.resolveStanding(repo(), cfg(), { gameName: target.gameName, tagLine: target.tagLine, soloQ: solo, evidence: "corto" }))
      .rejects.toMatchObject({ status: 400 })
    await expect(service.resolveStanding(repo(), cfg(), { gameName: target.gameName, tagLine: target.tagLine, soloQ: { ...solo, lp: 140 }, evidence: "Captura del cliente a las 00:05" }))
      .rejects.toMatchObject({ status: 400 })
    const resolved = await service.resolveStanding(repo(), cfg(), {
      gameName: target.gameName, tagLine: target.tagLine.toUpperCase(), soloQ: solo, evidence: "Captura del cliente a las 00:05 enviada por el participante",
    })
    expect(resolved.status).toBe("captured")
    expect(resolved.standings.find((s) => s.gameName === target.gameName)).toMatchObject({ status: "manual", soloQ: solo })
    // Una vez definitivo, no se vuelve a resolver.
    await expect(service.resolveStanding(repo(), cfg(), { gameName: target.gameName, tagLine: target.tagLine, soloQ: solo, evidence: "Otra evidencia distinta" }))
      .rejects.toMatchObject({ status: 409 })
    const approved = await service.approveClosure({ repo: repo(), cfg: cfg(), actor: "Organización" })
    const row = approved.results.payload.leaderboard.find((x) => x.base.gameName === target.gameName)
    expect(row?.data.soloQ).toMatchObject({ tier: "GOLD", rank: "II", lp: 40 })
  })

  it("con un empate pendiente (sorteo de El Constante) no se aprueba; la vista previa sí calcula", async () => {
    store.world().state.overlays = ["constantTie"]
    closureStore.autoCaptureMockClosure()
    const preview = await service.approveClosure({ repo: repo(), cfg: cfg(), actor: "", dryRun: true })
    expect(preview.dryRun).toBe(true)
    expect(preview.results.payload.categories.find((c) => c.id === "constant")?.outcome).toBe("pending_resolution")
    await expect(service.approveClosure({ repo: repo(), cfg: cfg(), actor: "Organización" })).rejects.toMatchObject({ status: 409, details: ["constant"] })
    expect(store.world().closure.record?.status).toBe("capturing")
  })

  it("la aprobación exige identificar a quien aprueba", async () => {
    closureStore.autoCaptureMockClosure()
    await expect(service.approveClosure({ repo: repo(), cfg: cfg(), actor: " " })).rejects.toMatchObject({ status: 400 })
  })
})
