import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import type { IngestReport } from "@/types/Ingest"

/**
 * RF-C7-02 / RF-C7-03 / RF-C7-08 — /api/jobs/ingest, /api/jobs/snapshot y /api/jobs/status.
 * Repositorio operativo en memoria y Riot simulado: sin Neon, Riot ni Vercel reales.
 */
vi.mock("@/lib/db", () => ({ default: vi.fn(() => Promise.reject(new Error("no debe usar la BD real"))) }))
const runIngestionMock = vi.fn()
vi.mock("@/lib/ingest/runIngestion", () => ({ runIngestion: (...args: unknown[]) => runIngestionMock(...args) }))

// Presupuesto compartido de Riot (ciclo 9): concedido salvo que la prueba indique otra cosa.
const reserveMock = vi.fn()
vi.mock("@/lib/ingest/riotBudget", () => ({ createRiotBudgetReserver: () => reserveMock }))

const { setOpsRepositoryForTests } = await import("@/lib/ops/service")
const { makeMemoryOps, participant } = await import("@/lib/ops/testUtils")

const SCHEDULER = "s".repeat(40)
const SNAPSHOT = "n".repeat(40)
const CRON = "c".repeat(40)
const CLOSURE = "a".repeat(40)

function req(path: string, method: "GET" | "POST", token?: string, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } })
}

const report = (over: Partial<IngestReport> = {}): IngestReport => ({
  status: "ok", phase: "active", event: { name: "x", start: "a", end: "b" }, window: null,
  participants: { total: 2, processed: 2, failed: 0, pending: [] },
  matches: { listed: 3, alreadyStored: 1, inserted: 2, duplicatesSkipped: 0, rejected: {} as IngestReport["matches"]["rejected"], recoverableFailures: 0, pending: 0 },
  incomplete: false, durationMs: 10, errors: [], ...over,
})

let ops: ReturnType<typeof makeMemoryOps>

beforeEach(() => {
  vi.stubEnv("SCHEDULER_SECRET", SCHEDULER)
  vi.stubEnv("SNAPSHOT_SECRET", SNAPSHOT)
  vi.stubEnv("CRON_SECRET", CRON)
  vi.stubEnv("ADMIN_CLOSURE_SECRET", CLOSURE)
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-11-25T12:00:00-03:00"))
  ops = makeMemoryOps({ now: Date.now(), participants: [] })
  setOpsRepositoryForTests(ops.repo)
  runIngestionMock.mockReset().mockResolvedValue(report())
  reserveMock.mockReset().mockResolvedValue("granted")
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("no debe llamar a la red") }))
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  setOpsRepositoryForTests(undefined)
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("REQ-RF-C7-02 POST /api/jobs/ingest", () => {
  it("401 sin Authorization, con CRON_SECRET o ADMIN_CLOSURE_SECRET", async () => {
    const { POST } = await import("./ingest/route")
    for (const token of [undefined, CRON, CLOSURE, "otro"]) expect((await POST(req("/api/jobs/ingest", "POST", token))).status).toBe(401)
    expect(runIngestionMock).not.toHaveBeenCalled()
  })

  it("falla cerrado sin SCHEDULER_SECRET ni SNAPSHOT_SECRET", async () => {
    vi.stubEnv("SCHEDULER_SECRET", "")
    vi.stubEnv("SNAPSHOT_SECRET", "")
    const { POST } = await import("./ingest/route")
    expect((await POST(req("/api/jobs/ingest", "POST", ""))).status).toBe(401)
  })

  it("200 con SCHEDULER_SECRET: reutiliza runIngestion y registra la ejecución", async () => {
    const { POST } = await import("./ingest/route")
    const res = await POST(req("/api/jobs/ingest", "POST", SCHEDULER, { "x-sologae-source": "scheduler" }))
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    const body = await res.json()
    expect(body).toMatchObject({ job: "ingest", status: "success", lease: "acquired", errorCode: null })
    expect(body.report.matches.inserted).toBe(2)
    expect(ops.state.runs[0]).toMatchObject({ source: "scheduler", status: "success" })
  })

  it("200 con SNAPSHOT_SECRET (uso manual); origen desconocido → manual", async () => {
    const { POST } = await import("./ingest/route")
    expect((await POST(req("/api/jobs/ingest", "POST", SNAPSHOT, { "x-sologae-source": "hack" }))).status).toBe(200)
    expect(ops.state.runs[0].source).toBe("manual")
  })

  it("ingesta parcial (deadline) → 200 incomplete; clave expirada → 500 riot_key_invalid", async () => {
    const { POST } = await import("./ingest/route")
    runIngestionMock.mockResolvedValueOnce(report({ incomplete: true }))
    expect(await (await POST(req("/api/jobs/ingest", "POST", SCHEDULER))).json()).toMatchObject({ status: "incomplete", errorCode: "deadline" })
    runIngestionMock.mockResolvedValueOnce(report({ incomplete: true, aborted: "riot_key_invalid" }))
    const res = await POST(req("/api/jobs/ingest", "POST", SCHEDULER))
    expect(res.status).toBe(500)
    expect((await res.json()).errorCode).toBe("riot_key_invalid")
  })

  it("lease ocupado → 409 busy sin ejecutar", async () => {
    await ops.repo.acquireLease("ingest", "otra", 360_000)
    const { POST } = await import("./ingest/route")
    const res = await POST(req("/api/jobs/ingest", "POST", SCHEDULER))
    expect(res.status).toBe(409)
    expect((await res.json()).status).toBe("busy")
    expect(runIngestionMock).not.toHaveBeenCalled()
  })

  it("error inesperado → 500 genérico sin detalles internos", async () => {
    runIngestionMock.mockRejectedValueOnce(new Error("detalle-secreto"))
    const { POST } = await import("./ingest/route")
    const res = await POST(req("/api/jobs/ingest", "POST", SCHEDULER))
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain("detalle-secreto")
  })

  it("BD no disponible para el lease → 503", async () => {
    setOpsRepositoryForTests({ ...ops.repo, acquireLease: async () => { throw new Error("fetch failed") } })
    const { POST } = await import("./ingest/route")
    expect((await POST(req("/api/jobs/ingest", "POST", SCHEDULER))).status).toBe(503)
  })

  it("ventana: 20:00 del primer día a 21:30 del último; tras el cierre solo a mano", async () => {
    vi.stubEnv("NEXT_PUBLIC_EVENT_START", "2027-01-15T21:00:00-03:00")
    vi.stubEnv("NEXT_PUBLIC_EVENT_END", "2027-02-14T21:00:00-03:00")
    const { POST } = await import("./ingest/route")
    const at = async (iso: string, source = "scheduler") => {
      vi.setSystemTime(new Date(iso))
      runIngestionMock.mockClear()
      const body = await (await POST(req("/api/jobs/ingest", "POST", SCHEDULER, { "x-sologae-source": source }))).json()
      return [body.status, runIngestionMock.mock.calls.length]
    }
    expect(await at("2027-01-15T19:59:59-03:00")).toEqual(["skipped", 0])
    expect(ops.state.runs).toHaveLength(0)
    expect(await at("2027-01-15T20:00:00-03:00")).toEqual(["success", 1])
    expect(await at("2027-02-14T21:29:59-03:00")).toEqual(["success", 1])
    expect(await at("2027-02-14T21:30:00-03:00")).toEqual(["skipped", 0])
    expect(await at("2027-02-14T21:40:00-03:00", "manual")).toEqual(["success", 1])
  })

  it("antes del inicio → skipped sin lease ni Riot", async () => {
    vi.setSystemTime(new Date("2026-11-20T12:00:00-03:00"))
    const { POST } = await import("./ingest/route")
    expect(await (await POST(req("/api/jobs/ingest", "POST", SCHEDULER))).json()).toMatchObject({ status: "skipped", phase: "before" })
    expect(ops.state.runs).toHaveLength(0)
  })

  it("entorno de solo lectura (DEMO) → 503", async () => {
    setOpsRepositoryForTests(null)
    const { POST } = await import("./ingest/route")
    expect((await POST(req("/api/jobs/ingest", "POST", SCHEDULER))).status).toBe(503)
  })
})

describe("REQ-RF-C7-03 POST /api/jobs/snapshot", () => {
  it("401 sin secreto válido", async () => {
    const { POST } = await import("./snapshot/route")
    expect((await POST(req("/api/jobs/snapshot", "POST", CRON))).status).toBe(401)
  })

  it("200: captura la franja; repetirlo en la misma franja no duplica", async () => {
    ops.ctl.participants = [participant("p1")]
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).includes("/league/v4/") ? new Response(JSON.stringify([{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "I", leaguePoints: 3, wins: 1, losses: 1 }])) : new Response("[]"),
    ))
    vi.stubEnv("RIOT_API_KEY", "test")
    vi.stubEnv("RIOT_MIN_INTERVAL_MS", "0")
    const { POST } = await import("./snapshot/route")
    const first = await (await POST(req("/api/jobs/snapshot", "POST", SCHEDULER))).json()
    expect(first).toMatchObject({ status: "success", report: { saved: 1, captures: { inserted: 1, duplicates: 0 } } })
    const second = await (await POST(req("/api/jobs/snapshot", "POST", SCHEDULER))).json()
    expect(second.report.captures).toEqual({ inserted: 0, duplicates: 1 })
    expect(ops.state.captures.size).toBe(1)
  })

  it("sin presupuesto compartido de Riot → incomplete, sin consultar Riot ni guardar", async () => {
    ops.ctl.participants = [participant("p1")]
    reserveMock.mockResolvedValue("blocked")
    const { POST } = await import("./snapshot/route")
    expect(await (await POST(req("/api/jobs/snapshot", "POST", SCHEDULER))).json()).toMatchObject({ status: "incomplete", report: { saved: 0 } })
    expect(fetch).not.toHaveBeenCalled()
  })

  it("fin del torneo → skipped", async () => {
    vi.setSystemTime(new Date("2026-12-05T12:00:00-03:00"))
    const { POST } = await import("./snapshot/route")
    expect(await (await POST(req("/api/jobs/snapshot", "POST", SCHEDULER))).json()).toMatchObject({ status: "skipped", phase: "finished" })
  })

  it("lease ocupado (p. ej. /api/snapshot en curso) → 409", async () => {
    await ops.repo.acquireLease("snapshot", "legacy", 360_000)
    const { POST } = await import("./snapshot/route")
    expect((await POST(req("/api/jobs/snapshot", "POST", SCHEDULER))).status).toBe(409)
  })
})

describe("REQ-RF-C7-08 GET /api/jobs/status", () => {
  it("401 sin secreto; 200 con estado sin datos sensibles", async () => {
    const { GET } = await import("./status/route")
    expect((await GET(req("/api/jobs/status", "GET"))).status).toBe(401)
    ops.ctl.participants = [participant("p1")]
    const ingest = await import("./ingest/route")
    await ingest.POST(req("/api/jobs/ingest", "POST", SCHEDULER))
    const res = await GET(req("/api/jobs/status", "GET", SNAPSHOT))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.jobs.find((j: { job: string }) => j.job === "ingest").lastRun.status).toBe("success")
    expect(JSON.stringify(body)).not.toMatch(/puuid|Bearer|s{40}/)
  })
})
