import { afterEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({ fail: null as null | { code?: string } }))
vi.mock("@/lib/db", () => {
  const sql = Object.assign(vi.fn(async () => []), {
    transaction: vi.fn(async () => {
      if (db.fail) throw Object.assign(new Error("db"), db.fail)
      return [[], [{ used: 1 }]]
    }),
  })
  return { default: sql }
})

import { createRiotBudgetReserver } from "./riotBudget"
import { createRiotClient, DeadlineReachedError, RiotBudgetUnavailableError } from "./riotClient"

const windows = [{ max: 15, windowMs: 1000 }, { max: 80, windowMs: 120_000 }]
afterEach(() => { db.fail = null; vi.restoreAllMocks() })

describe("Ciclo 9 — riot_request_budget inexistente o con error", () => {
  it("entorno real: bloquea (sin limitador local), registra el error y no consulta Riot", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {})
    db.fail = { code: "42P01" }
    const reserve = createRiotBudgetReserver(windows, { allowLocalFallback: false })!
    expect(await reserve("la2.api.riotgames.com")).toBe("blocked")
    expect(errorLog.mock.calls[0][0]).toMatch(/riot_request_budget inexistente.*detenidas/)

    db.fail = { code: "57P01" } // otro error de la base
    expect(await reserve("la2.api.riotgames.com")).toBe("blocked")

    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }))
    const client = createRiotClient({
      deadlineMs: Number.MAX_SAFE_INTEGER, perHost: true, minIntervalMs: 0, rateLimits: [], sleep: async () => {},
      fetchImpl: fetchImpl as unknown as typeof fetch, reserve,
    })
    const err = await client.get("https://la2.api.riotgames.com/x").catch((e) => e)
    expect(err).toBeInstanceOf(RiotBudgetUnavailableError)
    expect(err).toBeInstanceOf(DeadlineReachedError) // los trabajos posponen lo pendiente
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(client.stats!().budgetUnavailable).toBe(true)
  })

  it("simulación: se mantiene el limitador local", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    db.fail = { code: "42P01" }
    const reserve = createRiotBudgetReserver(windows, { allowLocalFallback: true })!
    expect(await reserve("la2.api.riotgames.com")).toBe("unavailable")
  })

  it("por defecto solo la simulación (isMockServerEnabled) permite la alternativa local", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    db.fail = { code: "42P01" }
    expect(await createRiotBudgetReserver(windows)!("h")).toBe("blocked")
  })

  it("con la tabla disponible: reserva concedida", async () => {
    expect(await createRiotBudgetReserver(windows, { allowLocalFallback: false })!("h")).toBe("granted")
  })
})
