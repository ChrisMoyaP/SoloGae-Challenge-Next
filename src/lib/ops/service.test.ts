import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/db", () => ({ default: vi.fn() }))
import { classifyError, JobInfrastructureError, runScheduledJob } from "./service"
import { makeMemoryOps } from "./testUtils"
import type { JobOutcome } from "@/types/Ops"

const ok: JobOutcome = { status: "success", errorCode: null, summary: { n: 1 } }
const quiet = () => {
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
}

afterEach(() => vi.restoreAllMocks())

describe("REQ-RF-C7-08 runScheduledJob (lease + registro + alertas)", () => {
  it("ejecución normal: registra, libera el lease y no alerta", async () => {
    const { repo, state } = makeMemoryOps()
    const r = await runScheduledJob({ job: "ingest", source: "scheduler", repo, work: async () => ({ outcome: ok, payload: 7 }) })
    expect(r).toMatchObject({ kind: "done", lease: "acquired", payload: 7, alerts: "none" })
    expect(state.runs).toHaveLength(1)
    expect(state.runs[0]).toMatchObject({ status: "success", source: "scheduler", summary: { n: 1 } })
    expect(await repo.getLease("ingest")).toBeNull()
  })

  it("ejecuciones simultáneas: la segunda se omite (busy) sin ejecutar el trabajo", async () => {
    const { repo } = makeMemoryOps()
    quiet()
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    const work2 = vi.fn(async () => ({ outcome: ok, payload: 2 }))
    const first = runScheduledJob({ job: "snapshot", source: "scheduler", repo, work: async () => { await gate; return { outcome: ok, payload: 1 } } })
    await new Promise((r) => setTimeout(r, 0))
    const second = await runScheduledJob({ job: "snapshot", source: "legacy-route", repo, work: work2 })
    expect(second.kind).toBe("busy")
    expect(work2).not.toHaveBeenCalled()
    release()
    expect((await first).kind).toBe("done")
    // Ya liberado: la siguiente corre.
    expect((await runScheduledJob({ job: "snapshot", source: "scheduler", repo, work: work2 })).kind).toBe("done")
  })

  it("repeticiones: cada ejecución tiene su run_id", async () => {
    const { repo, state } = makeMemoryOps()
    await runScheduledJob({ job: "ingest", source: "scheduler", repo, work: async () => ({ outcome: ok, payload: null }) })
    await runScheduledJob({ job: "ingest", source: "scheduler", repo, work: async () => ({ outcome: ok, payload: null }) })
    expect(new Set(state.runs.map((r) => r.runId)).size).toBe(2)
  })

  it("error en el trabajo: failed con código (sin mensaje) y lease liberado", async () => {
    const { repo, state } = makeMemoryOps()
    quiet()
    const r = await runScheduledJob({ job: "ingest", source: "scheduler", repo, work: async () => { throw Object.assign(new Error("password=xyz"), { code: "08006" }) } })
    expect(r).toMatchObject({ kind: "done", outcome: { status: "failed", errorCode: "db_error" } })
    expect(JSON.stringify(state.runs)).not.toContain("password")
    expect(await repo.getLease("ingest")).toBeNull()
  })

  it("recuperación tras lease expirado: marca la ejecución interrumpida y continúa", async () => {
    const { repo, state, ctl } = makeMemoryOps()
    const stale = await repo.acquireLease("ingest", "colgada", 1000)
    await repo.startRun({ runId: "colgada", job: "ingest", source: "scheduler", leaseUntil: stale!.leaseUntil })
    ctl.now += 5000
    const r = await runScheduledJob({ job: "ingest", source: "scheduler", repo, now: () => ctl.now, work: async () => ({ outcome: ok, payload: null }) })
    expect(r.kind).toBe("done")
    expect(state.runs.find((x) => x.runId === "colgada")).toMatchObject({ status: "incomplete", errorCode: "lease_expired" })
  })

  it("tablas sin migrar (42P01): ejecuta sin lease (transición), sin registrar", async () => {
    const { repo } = makeMemoryOps()
    quiet()
    const missing = Object.assign(new Error("relation does not exist"), { code: "42P01" })
    const broken = { ...repo, acquireLease: async () => { throw missing } }
    const r = await runScheduledJob({ job: "ingest", source: "vercel-cron", repo: broken, work: async () => ({ outcome: ok, payload: 1 }) })
    expect(r).toMatchObject({ kind: "done", lease: "unavailable", payload: 1 })
  })

  it("BD caída al adquirir el lease → JobInfrastructureError (el trabajo no corre)", async () => {
    const { repo } = makeMemoryOps()
    quiet()
    const broken = { ...repo, acquireLease: async () => { throw Object.assign(new Error("fetch failed"), { code: "ECONNRESET" }) } }
    const work = vi.fn()
    await expect(runScheduledJob({ job: "ingest", source: "scheduler", repo: broken, work })).rejects.toBeInstanceOf(JobInfrastructureError)
    expect(work).not.toHaveBeenCalled()
  })

  it("tres fallos consecutivos → alerta (solo registro sin Resend); un error aislado no", async () => {
    const { repo, state } = makeMemoryOps()
    quiet()
    const failing = async () => ({ outcome: { status: "failed" as const, errorCode: "unexpected" as const, summary: {} }, payload: null })
    const runs = []
    for (let i = 0; i < 3; i++) runs.push(await runScheduledJob({ job: "ingest", source: "scheduler", repo, env: {}, work: failing }))
    expect(runs.map((r) => (r.kind === "done" ? r.alerts : null))).toEqual(["none", "none", "logged"])
    expect(state.alerts.get("ingest:failures")?.state).toBe("firing")
    // Cuarto fallo dentro de las 6 h: sin nuevo aviso.
    const fourth = await runScheduledJob({ job: "ingest", source: "scheduler", repo, env: {}, work: failing })
    expect(fourth.kind === "done" && fourth.alerts).toBe("none")
    // Recuperación: aviso consolidado.
    const recovered = await runScheduledJob({ job: "ingest", source: "scheduler", repo, env: {}, work: async () => ({ outcome: ok, payload: null }) })
    expect(recovered.kind === "done" && recovered.alerts).toBe("logged")
    expect(state.alerts.get("ingest:failures")?.state).toBe("resolved")
  })

  it("classifyError: códigos de Postgres → db_error; resto → unexpected", () => {
    expect(classifyError({ code: "23505" })).toBe("db_error")
    expect(classifyError(new Error("NeonDbError"))).toBe("db_error")
    expect(classifyError(new Error("boom"))).toBe("unexpected")
    expect(classifyError("x")).toBe("unexpected")
  })
})
