import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/db", () => ({ default: vi.fn() }))
import { countConfirmed, freezePool, getPublicPool, isConfirmedParticipant, PoolError, poolTotal, resolveClosurePool, toPublicPool } from "./pool"
import { makeMemoryOps } from "./testUtils"
import type { EventConfig } from "@/constants/events"

const cfg: EventConfig = {
  name: "Test", start: new Date("2027-01-15T00:00:00-03:00"), end: new Date("2027-02-15T23:59:59-03:00"),
  startIso: "2027-01-15T00:00:00-03:00", endIso: "2027-02-15T23:59:59-03:00",
} as EventConfig
const START = cfg.start.getTime()
const c = (competitionStatus: string | null, twitchUsername: string | null = "canal") => ({ competitionStatus, twitchUsername })

describe("REQ-RF-C7-05 pozo", () => {
  it("confirmado = competition_status <> 'withdrawn' (y sin marcador RETIRADO); no depende de active", () => {
    expect(isConfirmedParticipant(c("active"))).toBe(true)
    expect(isConfirmedParticipant(c("suspended"))).toBe(true)
    expect(isConfirmedParticipant(c("disqualified"))).toBe(true)
    expect(isConfirmedParticipant(c(null))).toBe(true)
    expect(isConfirmedParticipant(c("withdrawn"))).toBe(false)
    expect(isConfirmedParticipant(c("active", " retirado "))).toBe(false)
    expect(countConfirmed([c("active"), c("withdrawn"), c("suspended")])).toBe(2)
  })

  it("pozo = confirmados × $15.000", () => {
    expect(poolTotal(20)).toBe(300_000)
    expect(poolTotal(-1)).toBe(0)
    expect(toPublicPool(null, 23)).toEqual({ status: "calculated", participants: 23, entryFee: 15000, total: 345_000, frozenAt: null })
  })

  it("antes del inicio no se puede congelar (409)", async () => {
    const { repo } = makeMemoryOps({ candidates: [c("active")] })
    await expect(freezePool({ repo, cfg, actor: "Org", nowMs: START - 1 })).rejects.toMatchObject({ status: 409 })
  })

  it("congelamiento repetido: idempotente, devuelve el primero", async () => {
    const { repo, ctl } = makeMemoryOps({ candidates: [c("active"), c("active"), c("withdrawn")] })
    await expect(freezePool({ repo, cfg, actor: " ", nowMs: START })).rejects.toBeInstanceOf(PoolError)
    const first = await freezePool({ repo, cfg, actor: "Org", nowMs: START + 60_000 })
    expect(first.alreadyFrozen).toBe(false)
    expect(first.pool).toMatchObject({ participants: 2, total: 30_000, frozenBy: "Org" })
    ctl.candidates.push(c("active"))
    const again = await freezePool({ repo, cfg, actor: "Otro", nowMs: START + 120_000 })
    expect(again.alreadyFrozen).toBe(true)
    expect(again.pool.participants).toBe(2)
  })

  it("cambios tras congelar (retiros, suspensiones) no cambian el pozo público ni el del cierre", async () => {
    const { repo, ctl } = makeMemoryOps({ candidates: [c("active"), c("active"), c("active")] })
    expect(await getPublicPool(cfg, repo)).toMatchObject({ status: "calculated", participants: 3 })
    expect(await resolveClosurePool(cfg, repo)).toEqual({ participants: 3, basis: "calculated" })
    await freezePool({ repo, cfg, actor: "Org", nowMs: START })
    ctl.candidates = [c("withdrawn"), c("suspended"), c("disqualified")]
    expect(await getPublicPool(cfg, repo)).toMatchObject({ status: "frozen", participants: 3, total: 45_000 })
    expect(await resolveClosurePool(cfg, repo)).toEqual({ participants: 3, basis: "frozen" })
  })

  it("migración sin aplicar (42P01): pozo calculado, sin error", async () => {
    const { repo } = makeMemoryOps({ candidates: [c("active")] })
    const broken = { ...repo, getPool: async () => { throw Object.assign(new Error("relation does not exist"), { code: "42P01" }) } }
    expect(await getPublicPool(cfg, broken)).toMatchObject({ status: "calculated", participants: 1 })
    const noCount = { ...broken, listPoolCandidates: async () => { throw new Error("db") } }
    expect(await resolveClosurePool(cfg, noCount)).toBeNull()
  })
})
