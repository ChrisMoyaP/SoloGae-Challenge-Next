import { describe, expect, it, vi } from "vitest"
import { sqlOpsRepository } from "./repository"
import { makeMemoryOps } from "./testUtils"
import type { BaselineRecord, PoolRecord, RankCapture } from "@/types/Ops"

const capture = (participantId: string, slot: string, lp = 10): RankCapture => ({
  participantId, eventKey: "ev", slot, capturedAt: slot, tier: "GOLD", rank: "II", lp, rankValue: 1000 + lp, wins: 1, losses: 1,
})

const baseline = (participantId: string, status: BaselineRecord["status"]): BaselineRecord => ({
  eventKey: "ev", participantId, status, capturedAt: null, tier: null, rank: null, lp: null, wins: null, losses: null,
  rankValue: null, reason: null, evidence: null, attempts: 1, approvedAt: null, approvedBy: null, locked: false,
})

const pool = (participants: number, frozenAt = "2027-01-15T03:10:00.000Z"): PoolRecord => ({
  eventKey: "ev", participants, entryFee: 15000, total: participants * 15000, frozenAt, frozenBy: "Org", method: "m", notes: null,
})

describe("REQ-RF-C7-08 lease atómico (memoria, equivalente al SQL)", () => {
  it("ejecuciones simultáneas: solo una obtiene el lease", async () => {
    const { repo } = makeMemoryOps()
    const [a, b] = await Promise.all([repo.acquireLease("ingest", "run-a", 60_000), repo.acquireLease("ingest", "run-b", 60_000)])
    expect([a, b].filter(Boolean)).toHaveLength(1)
    // Trabajos distintos no se bloquean entre sí.
    expect(await repo.acquireLease("snapshot", "run-c", 60_000)).not.toBeNull()
  })

  it("liberación condicionada al run_id: otra ejecución no puede liberar un lease ajeno", async () => {
    const { repo } = makeMemoryOps()
    await repo.acquireLease("ingest", "run-a", 60_000)
    expect(await repo.releaseLease("ingest", "run-b")).toBe(false)
    expect(await repo.acquireLease("ingest", "run-b", 60_000)).toBeNull()
    expect(await repo.releaseLease("ingest", "run-a")).toBe(true)
    expect(await repo.acquireLease("ingest", "run-b", 60_000)).not.toBeNull()
  })

  it("lease expirado: la siguiente ejecución lo recupera y la anterior queda interrumpida", async () => {
    const { repo, ctl } = makeMemoryOps()
    const lease = await repo.acquireLease("ingest", "run-a", 60_000)
    await repo.startRun({ runId: "run-a", job: "ingest", source: "scheduler", leaseUntil: lease!.leaseUntil })
    ctl.now += 61_000
    expect(await repo.getLease("ingest")).toBeNull()
    expect(await repo.acquireLease("ingest", "run-b", 60_000)).not.toBeNull()
    expect(await repo.expireStaleRuns("ingest")).toBe(1)
    const [run] = await repo.listRuns("ingest", 5)
    expect(run).toMatchObject({ runId: "run-a", status: "incomplete", errorCode: "lease_expired" })
    // La ejecución vieja ya no puede liberar el lease nuevo ni reescribir su resultado.
    expect(await repo.releaseLease("ingest", "run-a")).toBe(false)
    await repo.finishRun("run-a", { status: "success", errorCode: null, summary: {} })
    expect((await repo.listRuns("ingest", 5))[0].status).toBe("incomplete")
  })
})

describe("REQ-RF-C7-03 capturas por franja", () => {
  it("UNIQUE (participant_id, slot): repetir en la misma franja no duplica", async () => {
    const { repo } = makeMemoryOps()
    expect(await repo.saveCapture(capture("p1", "2027-01-20T15:00:00.000Z", 10))).toBe(true)
    expect(await repo.saveCapture(capture("p1", "2027-01-20T15:00:00.000Z", 99))).toBe(false)
    expect(await repo.saveCapture(capture("p2", "2027-01-20T15:00:00.000Z"))).toBe(true)
    expect(await repo.saveCapture(capture("p1", "2027-01-20T15:30:00.000Z"))).toBe(true)
    expect(await repo.captureStats("ev")).toEqual({ total: 3, lastSlot: "2027-01-20T15:30:00.000Z", lastSlotCount: 1 })
  })

  it("snapshot diario: el día de inicio conserva la línea base (keepExisting)", async () => {
    const { repo } = makeMemoryOps()
    const row = { participantId: "p1", date: "2027-01-15", tier: "GOLD", rank: "II", lp: 1, rankValue: 1 }
    expect(await repo.writeDailySnapshot({ ...row, keepExisting: true })).toBe("saved")
    expect(await repo.writeDailySnapshot({ ...row, lp: 50, keepExisting: true })).toBe("kept")
    expect(await repo.writeDailySnapshot({ ...row, date: "2027-01-16", keepExisting: false })).toBe("saved")
    expect(await repo.writeDailySnapshot({ ...row, date: "2027-01-16", lp: 70, keepExisting: false })).toBe("saved")
  })
})

describe("REQ-RF-C7-04/05 línea base y pozo", () => {
  it("línea base: captured y bloqueada no se sobrescriben", async () => {
    const { repo } = makeMemoryOps()
    expect(await repo.saveBaseline(baseline("p1", "needs_review"))).toBe(true)
    expect(await repo.saveBaseline(baseline("p1", "captured"))).toBe(true)
    expect(await repo.saveBaseline(baseline("p1", "error"))).toBe(false)
    expect(await repo.approveBaselines("ev", "2027-01-15T05:00:00.000Z", "Org")).toBe(1)
    expect(await repo.approveBaselines("ev", "2027-01-15T06:00:00.000Z", "Otro")).toBe(0)
    expect((await repo.listBaselines("ev"))[0]).toMatchObject({ locked: true, approvedBy: "Org" })
  })

  it("pozo: congelar es idempotente (el primero gana)", async () => {
    const { repo } = makeMemoryOps()
    expect((await repo.freezePool(pool(20))).participants).toBe(20)
    expect((await repo.freezePool(pool(18, "2027-01-16T00:00:00.000Z"))).participants).toBe(20)
    expect((await repo.getPool("ev"))?.total).toBe(300_000)
  })
})

describe("sqlOpsRepository (forma de las consultas)", () => {
  const tag = (rows: unknown[] = []) => vi.fn((...args: unknown[]) => Promise.resolve(args.length >= 0 ? rows : []))
  const text = (fn: ReturnType<typeof tag>, i = 0) => (fn.mock.calls[i][0] as unknown as TemplateStringsArray).join("?").replace(/\s+/g, " ")

  it("lease: un único INSERT … ON CONFLICT … DO UPDATE … WHERE lease_until < now() RETURNING", async () => {
    const sql = tag([{ run_id: "r1", lease_until: "2027-01-20T15:06:00.000Z" }])
    const lease = await sqlOpsRepository(sql as never).acquireLease("ingest", "r1", 360_000)
    expect(lease).toEqual({ runId: "r1", leaseUntil: "2027-01-20T15:06:00.000Z" })
    expect(sql).toHaveBeenCalledTimes(1)
    const q = text(sql)
    expect(q).toContain("INSERT INTO scheduled_job_leases")
    expect(q).toContain("ON CONFLICT (job) DO UPDATE")
    expect(q).toContain("WHERE scheduled_job_leases.lease_until < now()")
    expect(q).toContain("RETURNING run_id, lease_until")
    expect(sql.mock.calls[0].slice(1)).toEqual(["ingest", "r1", 360_000])
  })

  it("lease ocupado: sin filas → null", async () => {
    expect(await sqlOpsRepository(tag([]) as never).acquireLease("snapshot", "r2", 1000)).toBeNull()
  })

  it("liberación condicionada al run_id y a que no haya expirado", async () => {
    const sql = tag([{ job: "ingest" }])
    expect(await sqlOpsRepository(sql as never).releaseLease("ingest", "r1")).toBe(true)
    expect(text(sql)).toContain("WHERE job = ? AND run_id = ? AND lease_until > now()")
  })

  it("capturas con ON CONFLICT (participant_id, slot) DO NOTHING; pozo con DO NOTHING", async () => {
    const sql = tag([])
    const repo = sqlOpsRepository(sql as never)
    expect(await repo.saveCapture(capture("p1", "2027-01-20T15:00:00.000Z"))).toBe(false)
    expect(text(sql)).toContain("ON CONFLICT (participant_id, slot) DO NOTHING")
    await expect(repo.freezePool(pool(3))).rejects.toThrow()
    expect(text(sql, 1)).toContain("ON CONFLICT (event_key) DO NOTHING")
  })

  it("línea base: no sobrescribe filas bloqueadas ni capturadas", async () => {
    const sql = tag([])
    expect(await sqlOpsRepository(sql as never).saveBaseline(baseline("p1", "captured"))).toBe(false)
    expect(text(sql)).toContain("WHERE tournament_baselines.locked = false AND tournament_baselines.status <> 'captured'")
  })
})
