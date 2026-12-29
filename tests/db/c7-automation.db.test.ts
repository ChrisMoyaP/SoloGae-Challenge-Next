import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { sqlOpsRepository, type OpsRepository } from "@/lib/ops/repository"
import type { BaselineRecord, RankCapture } from "@/types/Ops"
import { blockExternalFetch, cleanupTestData, dbVerified, insertTestParticipants, newRunId, testingSql } from "./fixtures"

/**
 * Ciclo 7 — Tablas de automatización (scripts/sql/2027-01-c7-*.sql) en una rama Neon AISLADA
 * verificada: lease atómico, registro de ejecuciones, capturas por franja, línea base y pozo.
 * Clave de evento propia de la ejecución; todo se limpia al final. Sin E2E_DATABASE_URL verificada,
 * la suite se omite (queda PENDIENTE).
 */
const runId = newRunId()
const EVENT_KEY = `db-test-c7|${runId}`
const RUN_A = `db-test-${runId}-a`
const RUN_B = `db-test-${runId}-b`
let repo: OpsRepository
let ids: Map<number, string>

const capture = (participantId: string, slot: string, lp: number): RankCapture => ({
  participantId, eventKey: EVENT_KEY, slot, capturedAt: slot, tier: "GOLD", rank: "II", lp, rankValue: 1000 + lp, wins: 1, losses: 1,
})

const baseline = (participantId: string, status: BaselineRecord["status"]): BaselineRecord => ({
  eventKey: EVENT_KEY, participantId, status, capturedAt: "2027-01-15T03:07:00.000Z", tier: "GOLD", rank: "II", lp: 10, wins: 1, losses: 1,
  rankValue: 1010, reason: "prueba", evidence: null, attempts: 1, approvedAt: null, approvedBy: null, locked: false,
})

describe.runIf(dbVerified())("@db Ciclo 7 automatización (Neon aislada)", () => {
  beforeAll(async () => {
    blockExternalFetch(vi)
    const sql = await testingSql()
    repo = sqlOpsRepository(sql as unknown as Parameters<typeof sqlOpsRepository>[0])
    ids = await insertTestParticipants(runId, [{ n: 1, alias: "[test] C7 A" }, { n: 2, alias: "[test] C7 B" }])
  })

  afterAll(async () => {
    const sql = await testingSql()
    await sql`DELETE FROM scheduled_job_leases WHERE run_id IN (${RUN_A}, ${RUN_B})`
    await sql`DELETE FROM scheduled_job_runs WHERE run_id IN (${RUN_A}, ${RUN_B})`
    await sql`DELETE FROM rank_snapshot_captures WHERE event_key = ${EVENT_KEY}`
    await sql`DELETE FROM tournament_baselines WHERE event_key = ${EVENT_KEY}`
    await sql`DELETE FROM tournament_pool WHERE event_key = ${EVENT_KEY}`
    await cleanupTestData(runId)
  })

  it("lease: solicitudes simultáneas → una sola gana; liberación solo con su run_id", async () => {
    const sql = await testingSql()
    // Solo si no hay otra ejecución real en curso en la rama de pruebas.
    const current = (await sql`SELECT run_id FROM scheduled_job_leases WHERE job = 'snapshot' AND lease_until > now()`) as unknown[]
    if (current.length > 0) return
    const [a, b] = await Promise.all([repo.acquireLease("snapshot", RUN_A, 60_000), repo.acquireLease("snapshot", RUN_B, 60_000)])
    expect([a, b].filter(Boolean)).toHaveLength(1)
    const winner = a ? RUN_A : RUN_B
    const loser = a ? RUN_B : RUN_A
    expect(await repo.releaseLease("snapshot", loser)).toBe(false)
    expect(await repo.releaseLease("snapshot", winner)).toBe(true)
  })

  it("registro de ejecuciones: finishRun solo cierra las que están en curso", async () => {
    await repo.startRun({ runId: RUN_A, job: "snapshot", source: "manual", leaseUntil: new Date(Date.now() - 10 * 60_000).toISOString() })
    expect(await repo.expireStaleRuns("snapshot")).toBeGreaterThanOrEqual(1)
    await repo.finishRun(RUN_A, { status: "success", errorCode: null, summary: { n: 1 } })
    const sql = await testingSql()
    const [row] = (await sql`SELECT status, error_code FROM scheduled_job_runs WHERE run_id = ${RUN_A}`) as { status: string; error_code: string }[]
    expect(row).toEqual({ status: "incomplete", error_code: "lease_expired" })
  })

  it("capturas: UNIQUE (participant_id, slot) evita duplicados", async () => {
    const p1 = ids.get(1)!
    expect(await repo.saveCapture(capture(p1, "2027-01-20T15:00:00.000Z", 10))).toBe(true)
    expect(await repo.saveCapture(capture(p1, "2027-01-20T15:00:00.000Z", 99))).toBe(false)
    expect(await repo.saveCapture(capture(p1, "2027-01-20T15:30:00.000Z", 20))).toBe(true)
    expect(await repo.captureStats(EVENT_KEY)).toEqual({ total: 2, lastSlot: "2027-01-20T15:30:00.000Z", lastSlotCount: 1 })
  })

  it("línea base: captured y bloqueada no se sobrescriben; CHECK de bloqueo", async () => {
    const p2 = ids.get(2)!
    expect(await repo.saveBaseline(baseline(p2, "needs_review"))).toBe(true)
    expect(await repo.saveBaseline(baseline(p2, "captured"))).toBe(true)
    expect(await repo.saveBaseline(baseline(p2, "error"))).toBe(false)
    expect(await repo.approveBaselines(EVENT_KEY, "2027-01-15T05:00:00.000Z", "Org")).toBe(1)
    expect((await repo.listBaselines(EVENT_KEY))[0]).toMatchObject({ status: "captured", locked: true, approvedBy: "Org" })
  })

  it("pozo: congelar dos veces conserva el primero", async () => {
    const base = { eventKey: EVENT_KEY, entryFee: 15000, frozenBy: "Org", method: "prueba", notes: null }
    const first = await repo.freezePool({ ...base, participants: 20, total: 300_000, frozenAt: "2027-01-15T03:10:00.000Z" })
    const second = await repo.freezePool({ ...base, participants: 18, total: 270_000, frozenAt: "2027-01-16T03:10:00.000Z" })
    expect(second).toEqual(first)
    expect(first.total).toBe(300_000)
  })
})
