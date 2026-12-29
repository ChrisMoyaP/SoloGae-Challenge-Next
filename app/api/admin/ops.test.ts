import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

/** RF-C7-04 / RF-C7-05 / RF-C7-09 — /api/admin/pool y /api/admin/baseline (memoria; sin BD real). */
vi.mock("@/lib/db", () => ({ default: vi.fn(() => Promise.reject(new Error("no debe usar la BD real"))) }))

const { setOpsRepositoryForTests } = await import("@/lib/ops/service")
const { makeMemoryOps, participant } = await import("@/lib/ops/testUtils")
const { drawEventKey } = await import("@/lib/challenges")
const { getEventConfig } = await import("@/constants/events")

const CLOSURE = "a".repeat(40)
const SCHEDULER = "s".repeat(40)
let ops: ReturnType<typeof makeMemoryOps>

function req(path: string, method: "GET" | "POST", token?: string, body?: unknown) {
  return new NextRequest(`http://localhost${path}`, {
    method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.stubEnv("ADMIN_CLOSURE_SECRET", CLOSURE)
  vi.stubEnv("SCHEDULER_SECRET", SCHEDULER)
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-11-23T00:20:00-03:00"))
  ops = makeMemoryOps({
    now: Date.now(), participants: [participant("p1"), participant("p2")],
    candidates: [{ competitionStatus: "active", twitchUsername: "a" }, { competitionStatus: "active", twitchUsername: "b" }, { competitionStatus: "withdrawn", twitchUsername: "c" }],
  })
  setOpsRepositoryForTests(ops.repo)
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})

afterEach(() => {
  setOpsRepositoryForTests(undefined)
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("REQ-RF-C7-05 /api/admin/pool", () => {
  it("401 sin secreto o con el del planificador", async () => {
    const { GET, POST } = await import("./pool/route")
    expect((await GET(req("/api/admin/pool", "GET"))).status).toBe(401)
    expect((await POST(req("/api/admin/pool", "POST", SCHEDULER, { action: "freeze", actor: "Org", confirm: true }))).status).toBe(401)
    vi.stubEnv("ADMIN_CLOSURE_SECRET", "")
    expect((await GET(req("/api/admin/pool", "GET", ""))).status).toBe(401)
  })

  it("GET: pozo calculado con participantes confirmados (no retirados)", async () => {
    const { GET } = await import("./pool/route")
    expect(await (await GET(req("/api/admin/pool", "GET", CLOSURE))).json()).toMatchObject({ pool: { status: "calculated", participants: 2, total: 30_000 }, confirmedNow: 2 })
  })

  it("POST exige confirm y actor; congelar es idempotente; cambios posteriores no lo alteran", async () => {
    const { GET, POST } = await import("./pool/route")
    expect((await POST(req("/api/admin/pool", "POST", CLOSURE, { action: "freeze", actor: "Org" }))).status).toBe(400)
    expect((await POST(req("/api/admin/pool", "POST", CLOSURE, { action: "freeze", actor: "", confirm: true }))).status).toBe(400)
    expect((await POST(req("/api/admin/pool", "POST", CLOSURE, { action: "otra", confirm: true }))).status).toBe(400)
    expect((await POST(req("/api/admin/pool", "POST", CLOSURE, "[]"))).status).toBe(400)
    const first = await (await POST(req("/api/admin/pool", "POST", CLOSURE, { action: "freeze", actor: "Org", confirm: true }))).json()
    expect(first).toMatchObject({ alreadyFrozen: false, pool: { status: "frozen", participants: 2 }, frozenBy: "Org" })
    ops.ctl.candidates = [{ competitionStatus: "withdrawn", twitchUsername: "a" }]
    const again = await (await POST(req("/api/admin/pool", "POST", CLOSURE, { action: "freeze", actor: "Otro", confirm: true }))).json()
    expect(again).toMatchObject({ alreadyFrozen: true, pool: { participants: 2 }, frozenBy: "Org" })
    expect(await (await GET(req("/api/admin/pool", "GET", CLOSURE))).json()).toMatchObject({ pool: { status: "frozen", participants: 2 }, confirmedNow: 0 })
  })

  it("antes del inicio → 409", async () => {
    vi.setSystemTime(new Date("2026-11-22T23:59:00-03:00"))
    const { POST } = await import("./pool/route")
    expect((await POST(req("/api/admin/pool", "POST", CLOSURE, { action: "freeze", actor: "Org", confirm: true }))).status).toBe(409)
  })
})

describe("REQ-RF-C7-04 /api/admin/baseline", () => {
  const key = () => drawEventKey(getEventConfig())

  it("401 sin secreto", async () => {
    const { GET, POST } = await import("./baseline/route")
    expect((await GET(req("/api/admin/baseline", "GET"))).status).toBe(401)
    expect((await POST(req("/api/admin/baseline", "POST", SCHEDULER, { action: "approve", actor: "Org", confirm: true }))).status).toBe(401)
  })

  it("pending → resolución con evidencia → aprobación bloqueada e idempotente", async () => {
    const { GET, POST } = await import("./baseline/route")
    expect(await (await GET(req("/api/admin/baseline", "GET", CLOSURE))).json()).toMatchObject({ approved: false, counts: { missing: 2 } })
    // Aprobar con pendientes → 409.
    expect((await POST(req("/api/admin/baseline", "POST", CLOSURE, { action: "approve", actor: "Org", confirm: true }))).status).toBe(409)
    expect((await POST(req("/api/admin/baseline", "POST", CLOSURE, { action: "approve", actor: "Org" }))).status).toBe(400)
    const soloQ = { tier: "GOLD", rank: "II", lp: 10, wins: 1, losses: 1 }
    for (const g of ["GameP1", "GameP2"]) {
      const res = await POST(req("/api/admin/baseline", "POST", CLOSURE, { action: "resolve", gameName: g, tagLine: "LAS", soloQ, evidence: "Revisión del historial de match-v5.", actor: "Org" }))
      expect(res.status).toBe(200)
    }
    expect((await POST(req("/api/admin/baseline", "POST", CLOSURE, { action: "resolve", gameName: "GameP1", tagLine: "LAS", soloQ: { tier: "X" }, evidence: "x".repeat(20), actor: "Org" }))).status).toBe(400)
    const approved = await (await POST(req("/api/admin/baseline", "POST", CLOSURE, { action: "approve", actor: "Org", confirm: true }))).json()
    expect(approved).toMatchObject({ alreadyApproved: false, summary: { approved: true } })
    expect(await (await POST(req("/api/admin/baseline", "POST", CLOSURE, { action: "approve", actor: "Otro", confirm: true }))).json()).toMatchObject({ alreadyApproved: true })
    expect([...ops.state.baselines.values()].every((b) => b.locked && b.eventKey === key())).toBe(true)
  })

  it("capture fuera del torneo → 409; acción desconocida → 400", async () => {
    const { POST } = await import("./baseline/route")
    expect((await POST(req("/api/admin/baseline", "POST", CLOSURE, { action: "x" }))).status).toBe(400)
    vi.setSystemTime(new Date("2026-11-10T12:00:00-03:00"))
    expect((await POST(req("/api/admin/baseline", "POST", CLOSURE, { action: "capture" }))).status).toBe(409)
  })
})
