import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { blockExternalFetch, dbVerified, newRunId, testingSql } from "./fixtures"

/**
 * Ciclo 9 — Reserva ATÓMICA del presupuesto de Riot en Neon (riot_request_budget), contra la rama
 * aislada de sologae-testing. Host ficticio por ejecución: no interfiere con nada real.
 */
const host = `zzt-${newRunId()}.budget.test`

describe.runIf(dbVerified())("@db Ciclo 9 presupuesto de Riot compartido (reserva atómica)", () => {
  let sql: Awaited<ReturnType<typeof testingSql>>
  beforeAll(async () => {
    blockExternalFetch(vi)
    sql = await testingSql()
  })
  afterAll(async () => {
    if (sql) await sql`DELETE FROM riot_request_budget WHERE host = ${host}`
  })

  it("30 reservas simultáneas (dos 'procesos' de 15) con cupo 10/120 s: se conceden exactamente 10", async () => {
    const { createRiotBudgetReserver } = await import("@/lib/ingest/riotBudget")
    const windows = [{ max: 100, windowMs: 1000 }, { max: 10, windowMs: 120_000 }]
    const procA = createRiotBudgetReserver(windows)!
    const procB = createRiotBudgetReserver(windows)!
    const decisions = await Promise.all(Array.from({ length: 30 }, (_, i) => (i % 2 ? procA : procB)(host)))
    expect(decisions.filter((d) => d === "granted")).toHaveLength(10)
    expect(decisions.filter((d) => d === "denied")).toHaveLength(20)
    const [row] = (await sql`SELECT COALESCE(SUM(used), 0)::int AS used FROM riot_request_budget WHERE host = ${host}`) as { used: number }[]
    expect(row.used).toBe(10) // ni una reserva de más
  })

  it("la ventana corta (1 s) también se respeta entre procesos", async () => {
    const { createRiotBudgetReserver } = await import("@/lib/ingest/riotBudget")
    const shortHost = `${host}.short`
    try {
      const r = createRiotBudgetReserver([{ max: 3, windowMs: 1000 }, { max: 80, windowMs: 120_000 }])!
      const decisions = await Promise.all(Array.from({ length: 8 }, () => r(shortHost)))
      // Pueden caer en 2 segundos distintos: como máximo 3 por segundo.
      const granted = decisions.filter((d) => d === "granted").length
      expect(granted).toBeGreaterThanOrEqual(3)
      expect(granted).toBeLessThanOrEqual(6)
      const perSecond = (await sql`SELECT used FROM riot_request_budget WHERE host = ${shortHost}`) as { used: number }[]
      expect(perSecond.every((s) => s.used <= 3)).toBe(true)
    } finally {
      await sql`DELETE FROM riot_request_budget WHERE host = ${shortHost}`
    }
  })
})
