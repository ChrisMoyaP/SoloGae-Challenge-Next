import { NextRequest } from "next/server"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { generateDataset } from "../../../mocks/generate"
import type { MockDataset } from "../../../mocks/types"

/**
 * Ciclo 7 — Escenarios de operación en la simulación (POST /api/mock/ops) con la lógica real:
 * lease, ingesta, snapshot por franja, línea base, pozo y alertas, sobre el Riot simulado y la
 * memoria. Sin red, sin base de datos y sin correo.
 */
vi.mock("@/lib/db", async () => {
  const { createMockSql } = await import("./sql")
  return { default: createMockSql() }
})

let ds: MockDataset
let store: typeof import("./store")
let fetchMod: typeof import("./fetchInterceptor")
let route: typeof import("../../../app/api/mock/[...path]/route")
const MIN = 60_000
const riotUrls: string[] = []

type State = {
  ops: {
    jobs: { job: string; lease: { held: boolean }; lastRun: { status: string; errorCode: string | null; source: string } | null; consecutiveFailures: number }[]
    captures: { total: number; lastSlot: string | null; lastSlotCount: number } | null
    pool: { status: string; participants: number; total: number } | null
    alerts: { key: string; state: string }[]
  }
  baseline: { approved: boolean; counts: Record<string, number>; participants: { gameName: string; status: string }[] }
  participants: { id: string; gameName: string; competitionStatus: string }[]
  error?: string
}

async function setNow(ms: number) {
  vi.setSystemTime(ms)
  store.setSimNow(ms, true)
}

async function post(action: string, body: Record<string, unknown>): Promise<{ status: number; body: State }> {
  const res = await route.POST(new NextRequest(`http://localhost/api/mock/${action}`, { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ path: [action] }) })
  return { status: res.status, body: (await res.json()) as State }
}
const ops = (body: Record<string, unknown>) => post("ops", body)
const job = (s: State, name: string) => s.ops.jobs.find((j) => j.job === name)!

beforeAll(async () => {
  ds = generateDataset()
  vi.stubEnv("NODE_ENV", "development")
  vi.stubEnv("SOLOGAE_MOCK", "1")
  vi.stubEnv("VERCEL", "")
  vi.stubEnv("VERCEL_ENV", "")
  vi.stubEnv("NEXT_PUBLIC_EVENT_NAME", ds.event.name)
  vi.stubEnv("NEXT_PUBLIC_EVENT_START", ds.event.start)
  vi.stubEnv("NEXT_PUBLIC_EVENT_END", ds.event.end)
  vi.stubEnv("RESEND_API_KEY", "no-debe-usarse")
  vi.stubEnv("ALERT_EMAIL_TO", "org@example.com")
  vi.stubEnv("CONTACT_FROM_EMAIL", "noreply@example.com")
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
  store = await import("./store")
  fetchMod = await import("./fetchInterceptor")
  route = await import("../../../app/api/mock/[...path]/route")
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.includes("api.resend.com")) throw new Error("la simulación nunca envía correos")
    if (url.includes("riotgames.com")) riotUrls.push(url)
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
  vi.restoreAllMocks()
})

beforeEach(async () => {
  store.setWorldForTests(ds)
  riotUrls.length = 0
  await setNow(Date.parse(ds.event.start) + 10 * MIN)
})

describe("REQ-RF-C7-01..08 operación en la simulación", () => {
  it("éxito: ingesta y snapshot; la misma franja no duplica capturas", async () => {
    const ingest = await ops({ action: "run", job: "ingest" })
    expect(ingest.status).toBe(200)
    expect(job(ingest.body, "ingest").lastRun).toMatchObject({ status: "success", source: "simulation" })
    const snap = (await ops({ action: "run", job: "snapshot" })).body
    expect(job(snap, "snapshot").lastRun?.status).toMatch(/success|incomplete/)
    const total = snap.ops.captures!.total
    expect(total).toBeGreaterThan(0)
    await setNow(Date.parse(ds.event.start) + 20 * MIN)
    expect((await ops({ action: "run", job: "snapshot" })).body.ops.captures!.total).toBe(total)
    await setNow(Date.parse(ds.event.start) + 40 * MIN)
    expect((await ops({ action: "run", job: "snapshot" })).body.ops.captures!.total).toBeGreaterThan(total)
  })

  it("línea base: pending → captured/needs_review → resolución → aprobación bloqueada", async () => {
    const before = (await post("state", {})).body
    expect(before.baseline.counts.missing).toBeGreaterThan(0)
    const snap = (await ops({ action: "run", job: "snapshot" })).body
    expect(snap.baseline.counts.missing).toBe(0)
    expect((await ops({ action: "baselineApprove" })).body.baseline.approved).toBe(snap.baseline.participants.every((p) => p.status === "captured"))
    // Resolver a mano los que no quedaron capturados y aprobar.
    for (const p of snap.baseline.participants.filter((x) => x.status !== "captured")) {
      const id = snap.participants.find((x) => x.gameName === p.gameName)!.id
      expect((await ops({ action: "baselineResolve", participantId: id })).status).toBe(200)
    }
    const approved = (await ops({ action: "baselineApprove" })).body
    expect(approved.baseline.approved).toBe(true)
    // Repetir la aprobación no cambia nada; el snapshot ya no consulta historial.
    expect((await ops({ action: "baselineApprove" })).status).toBe(200)
    riotUrls.length = 0
    await setNow(Date.parse(ds.event.start) + 45 * MIN)
    await ops({ action: "run", job: "snapshot" })
    expect(riotUrls.some((u) => u.includes("/ids?queue=420"))).toBe(false)
  })

  it("pozo: calculado, congelado y estable ante retiros posteriores", async () => {
    const s0 = (await post("state", {})).body
    expect(s0.ops.pool).toMatchObject({ status: "calculated" })
    const confirmed = s0.ops.pool!.participants
    const frozen = (await ops({ action: "freezePool" })).body
    expect(frozen.ops.pool).toMatchObject({ status: "frozen", participants: confirmed, total: confirmed * 15000 })
    const victim = s0.participants.find((p) => p.competitionStatus === "active")!
    const after = (await post("admin", { action: "status", participantId: victim.id, value: "withdrawn" })).body
    expect(after.ops.pool).toMatchObject({ status: "frozen", participants: confirmed })
    // Congelar otra vez: idempotente.
    expect((await ops({ action: "freezePool" })).body.ops.pool?.participants).toBe(confirmed)
  })

  it("pozo sin congelar: un retiro lo reduce", async () => {
    const s0 = (await post("state", {})).body
    const victim = s0.participants.find((p) => p.competitionStatus === "active")!
    const after = (await post("admin", { action: "status", participantId: victim.id, value: "withdrawn" })).body
    expect(after.ops.pool!.participants).toBe(s0.ops.pool!.participants - 1)
  })

  it("antes del inicio no se puede congelar", async () => {
    await setNow(Date.parse(ds.event.start) - MIN)
    const res = await ops({ action: "freezePool" })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/aún no comienza/)
  })

  it("ingesta parcial (deadline simulado) y pendientes", async () => {
    await setNow(Date.parse(ds.event.start) + 3 * 86_400_000)
    await ops({ action: "budget", value: 5 })
    const s = (await ops({ action: "run", job: "ingest" })).body
    expect(job(s, "ingest").lastRun).toMatchObject({ status: "incomplete", errorCode: "deadline" })
    await ops({ action: "budget", value: null })
  })

  it("errores 5xx y 429 de Riot: reintentos y resultado registrado", async () => {
    await ops({ action: "fault", value: "rate_limit" })
    const rl = (await ops({ action: "run", job: "snapshot" })).body
    expect(job(rl, "snapshot").lastRun?.status).toMatch(/success|incomplete/)
    await ops({ action: "fault", value: "server_error" })
    const se = (await ops({ action: "run", job: "snapshot" })).body
    expect(job(se, "snapshot").lastRun).toMatchObject({ status: "incomplete", errorCode: "partial" })
  })

  it("clave expirada (401): aborta; tras 2 ejecuciones alerta (solo registro, sin correo); recuperación", async () => {
    await ops({ action: "fault", value: "key_expired" })
    await ops({ action: "run", job: "ingest" })
    const second = (await ops({ action: "run", job: "ingest" })).body
    expect(job(second, "ingest").lastRun).toMatchObject({ status: "failed", errorCode: "riot_key_invalid" })
    expect(second.ops.alerts.find((a) => a.key === "riot:key_invalid")?.state).toBe("firing")
    await ops({ action: "fault", value: "none" })
    const ok = (await ops({ action: "run", job: "ingest" })).body
    expect(ok.ops.alerts.find((a) => a.key === "riot:key_invalid")?.state).toBe("resolved")
  })

  it("lease ocupado (ejecución simultánea) y lease expirado (recuperación)", async () => {
    await ops({ action: "holdLease", job: "ingest" })
    const busy = await ops({ action: "run", job: "ingest" })
    expect(busy.status).toBe(400)
    expect(busy.body.error).toMatch(/Lease ocupado/)
    await ops({ action: "expireLease", job: "ingest" })
    const recovered = (await ops({ action: "run", job: "ingest" })).body
    expect(job(recovered, "ingest").lastRun?.status).toBe("success")
    expect(job(recovered, "ingest").lease.held).toBe(false)
  })

  it("reinicio y escenarios vacían la operación; validaciones de entrada", async () => {
    await ops({ action: "run", job: "ingest" })
    expect(job((await ops({ action: "reset" })).body, "ingest").lastRun).toBeNull()
    expect((await ops({ action: "run", job: "otro" })).status).toBe(400)
    expect((await ops({ action: "fault", value: "x" })).status).toBe(400)
    expect((await ops({ action: "budget", value: 0 })).status).toBe(400)
    expect((await ops({ action: "nada" })).status).toBe(400)
    await ops({ action: "run", job: "ingest" })
    expect(job((await post("scenario", { id: "opsStart" })).body, "ingest").lastRun).toBeNull()
  })
})
