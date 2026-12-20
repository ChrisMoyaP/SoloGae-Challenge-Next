import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { sqlClosureRepository, type ClosureRepository, type FrozenResults } from "@/lib/closure/repository"
import type { FinalStanding } from "@/types/Closure"
import { blockExternalFetch, cleanupTestData, dbVerified, insertTestParticipants, newRunId, testingSql } from "./fixtures"

/**
 * RF-C6-14 / RF-C6-15 — Tablas del cierre (scripts/sql/2026-12-c6-tournament-closure.sql) en una rama
 * Neon AISLADA verificada. Clave de evento propia de la ejecución (no toca ningún periodo real);
 * todo se limpia al final. Sin E2E_DATABASE_URL verificada, la suite se omite (queda PENDIENTE).
 */
const runId = newRunId()
const EVENT_KEY = `db-test-closure|${runId}`
let repo: ClosureRepository
let ids: Map<number, string>

const standing = (participantId: string, over: Partial<FinalStanding> = {}): FinalStanding => ({
  participantId, status: "observed", soloQ: { tier: "GOLD", rank: "I", lp: 50, wins: 10, losses: 8 }, lastMatchId: "TST1_1",
  lastMatchEnd: 1_700_000_000_000, observedAt: "2026-12-01T03:20:00.000Z", capturedAt: null, reason: "Primera lectura", evidence: null, ...over,
})

describe.runIf(dbVerified())("@db RF-C6-14 cierre del torneo (Neon aislada)", () => {
  beforeAll(async () => {
    blockExternalFetch(vi)
    const sql = await testingSql()
    repo = sqlClosureRepository(sql as unknown as Parameters<typeof sqlClosureRepository>[0])
    ids = await insertTestParticipants(runId, [{ n: 1, alias: "[test] Cierre A" }, { n: 2, alias: "[test] Cierre B" }])
  })

  afterAll(async () => {
    const sql = await testingSql()
    await sql`DELETE FROM tournament_results WHERE event_key = ${EVENT_KEY}`
    await sql`DELETE FROM tournament_final_standings WHERE event_key = ${EVENT_KEY}`
    await sql`DELETE FROM tournament_closures WHERE event_key = ${EVENT_KEY}`
    await cleanupTestData(runId)
  })

  it("iniciar el cierre es idempotente", async () => {
    const a = await repo.startClosure(EVENT_KEY, "2026-12-01T03:00:00.000Z")
    const b = await repo.startClosure(EVENT_KEY, "2026-12-01T03:00:00.000Z")
    expect(a).toEqual(b)
    expect(a.status).toBe("capturing")
  })

  it("una captura definitiva no se sobrescribe (ON CONFLICT ... WHERE)", async () => {
    const id = ids.get(1)!
    await repo.saveStanding(EVENT_KEY, standing(id))
    await repo.saveStanding(EVENT_KEY, standing(id, { status: "captured", capturedAt: "2026-12-01T03:31:00.000Z", reason: null }))
    await repo.saveStanding(EVENT_KEY, standing(id, { status: "needs_review", soloQ: null, reason: "posterior" }))
    const [row] = (await repo.listStandings(EVENT_KEY)).filter((s) => s.participantId === id)
    expect(row).toMatchObject({ status: "captured", soloQ: { tier: "GOLD", lp: 50 }, capturedAt: "2026-12-01T03:31:00.000Z" })
  })

  it("una resolución manual exige evidencia (CHECK)", async () => {
    await expect(repo.saveStanding(EVENT_KEY, standing(ids.get(2)!, { status: "manual", evidence: null }))).rejects.toThrow()
    await repo.saveStanding(EVENT_KEY, standing(ids.get(2)!, { status: "manual", evidence: "VOD revisado por la organización" }))
    expect((await repo.listStandings(EVENT_KEY)).find((s) => s.participantId === ids.get(2))?.status).toBe("manual")
  })

  it("resultados: se guardan una sola vez y la aprobación no se repite", async () => {
    const payload = { version: 1, eventKey: EVENT_KEY, computedAt: "2026-12-01T04:00:00.000Z" } as unknown as FrozenResults
    const first = await repo.saveResults(EVENT_KEY, { computedAt: "2026-12-01T04:00:00.000Z", payloadHash: "h1", payload })
    const second = await repo.saveResults(EVENT_KEY, { computedAt: "2026-12-01T05:00:00.000Z", payloadHash: "h2", payload })
    expect(second.payloadHash).toBe("h1")
    expect(first.payload).toEqual(payload)
    const approved = await repo.markApproved(EVENT_KEY, "2026-12-01T04:00:00.000Z", "Organización")
    const again = await repo.markApproved(EVENT_KEY, "2026-12-02T04:00:00.000Z", "Otra persona")
    expect(approved).toMatchObject({ status: "approved", approvedBy: "Organización" })
    expect(again).toEqual(approved)
  })

  it("un cierre aprobado exige fecha y responsable (CHECK)", async () => {
    const sql = await testingSql()
    await expect(sql`INSERT INTO tournament_closures (event_key, status, event_end) VALUES (${`${EVENT_KEY}-x`}, 'approved', NOW())`).rejects.toThrow()
  })
})
