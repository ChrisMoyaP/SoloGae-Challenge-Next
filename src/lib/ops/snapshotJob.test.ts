import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/db", () => ({ default: vi.fn() }))
const storedRanks = vi.hoisted(() => ({ value: null as Map<string, { soloQ: { tier: string; rank: string; lp: number; wins: number; losses: number } | null; checkedAtMs: number }> | null }))
vi.mock("@/lib/ingest/liveDetection", async (orig) => ({
  ...(await orig<typeof import("@/lib/ingest/liveDetection")>()),
  loadStoredRanks: async () => storedRanks.value,
  saveRank: async () => undefined,
}))
import { DeadlineReachedError, RiotAuthError, type RiotClient } from "@/lib/ingest/riotClient"
import { runSnapshotJob, snapshotOutcome } from "./snapshotJob"
import { makeMemoryOps, participant } from "./testUtils"
import type { EventConfig } from "@/constants/events"

const cfg = {
  name: "Test", start: new Date("2027-01-15T00:00:00-03:00"), end: new Date("2027-02-15T23:59:59-03:00"),
  startIso: "2027-01-15T00:00:00-03:00", endIso: "2027-02-15T23:59:59-03:00",
} as EventConfig
const EVENT_KEY = `${cfg.startIso}|${cfg.endIso}`
const START = cfg.start.getTime()
const league = (lp: number) => [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: lp, wins: 10, losses: 9 }]
const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** Riot simulado por URL. `since` = ids de partidas SoloQ desde el inicio por PUUID. */
function fakeRiot(opts: { lp?: number; since?: Record<string, string[]>; fail?: (url: string) => Response | Error | null } = {}): RiotClient & { urls: string[] } {
  const urls: string[] = []
  return {
    urls,
    async get(url: string) {
      urls.push(url)
      const forced = opts.fail?.(url)
      if (forced instanceof Error) throw forced
      if (forced) return forced
      if (url.includes("/league/v4/entries/by-puuid/")) return res(league(opts.lp ?? 50))
      const m = /by-puuid\/([^/]+)\/ids\?queue=420&(startTime|endTime)/.exec(url)
      if (m) return res(m[2] === "startTime" ? (opts.since?.[decodeURIComponent(m[1])] ?? []) : [])
      return res({}, 404)
    },
  }
}

afterEach(() => { vi.restoreAllMocks(); storedRanks.value = null })

describe("REQ-RF-C7-03/04 snapshot por franja y línea base", () => {
  it("antes del inicio y después del fin: skipped sin consultar Riot", async () => {
    const { repo } = makeMemoryOps({ participants: [participant("p1")] })
    const riot = fakeRiot()
    expect((await runSnapshotJob({ cfg, nowMs: START - 1, riot, repo })).status).toBe("skipped")
    expect((await runSnapshotJob({ cfg, nowMs: cfg.end.getTime() + 1, riot, repo })).phase).toBe("finished")
    expect(riot.urls).toHaveLength(0)
  })

  it("primera ejecución tras el inicio: snapshot diario, captura de la franja y línea base con hora real", async () => {
    const now = START + 7 * 60_000
    const { repo, state } = makeMemoryOps({ now, participants: [participant("p1"), participant("p2")] })
    const r = await runSnapshotJob({ cfg, nowMs: now, riot: fakeRiot({ since: { "puuid-p2": ["LA2_1"] } }), repo, clock: () => now })
    expect(r).toMatchObject({ status: "ok", baselineDay: true, saved: 2, captures: { inserted: 2, duplicates: 0 }, slot: "2027-01-15T03:00:00.000Z" })
    expect(r.baseline).toMatchObject({ active: true, attempted: 2, captured: 1, needsReview: 1, pendingAfter: 0 })
    const p1 = [...state.baselines.values()].find((b) => b.participantId === "p1")!
    expect(p1.capturedAt).toBe(new Date(now).toISOString())
    expect([...state.baselines.values()].find((b) => b.participantId === "p2")!.status).toBe("needs_review")
    expect(state.snapshotSync.get("p1")).toMatchObject({ error: null, baselineStatus: "captured" })
    expect(snapshotOutcome(r).status).toBe("success")
  })

  it("snapshots duplicados: misma franja no duplica; día de inicio conserva la línea base diaria", async () => {
    const now = START + 7 * 60_000
    const { repo, state, ctl } = makeMemoryOps({ now, participants: [participant("p1")] })
    await runSnapshotJob({ cfg, nowMs: now, riot: fakeRiot({ lp: 50 }), repo, clock: () => now })
    ctl.now = now + 10 * 60_000
    const again = await runSnapshotJob({ cfg, nowMs: ctl.now, riot: fakeRiot({ lp: 70 }), repo, clock: () => ctl.now })
    expect(again.captures).toEqual({ inserted: 0, duplicates: 1 })
    expect(again.keptBaseline).toBe(1)
    expect(state.daily.get("p1|2027-01-15")?.lp).toBe(50)
    // Siguiente franja: nueva captura.
    ctl.now = now + 30 * 60_000
    expect((await runSnapshotJob({ cfg, nowMs: ctl.now, riot: fakeRiot(), repo, clock: () => ctl.now })).captures.inserted).toBe(1)
    // La línea base capturada no se vuelve a intentar.
    expect(state.captures.size).toBe(2)
  })

  it("no inventa capturas omitidas: una franja sin ejecución queda vacía", async () => {
    const t1 = Date.parse("2027-01-20T12:00:00-03:00")
    const { repo, state } = makeMemoryOps({ now: t1, participants: [participant("p1")] })
    await runSnapshotJob({ cfg, nowMs: t1, riot: fakeRiot(), repo, clock: () => t1 })
    const t3 = t1 + 60 * 60_000
    await runSnapshotJob({ cfg, nowMs: t3, riot: fakeRiot(), repo, clock: () => t3 })
    expect([...state.captures.values()].map((c) => c.slot)).toEqual(["2027-01-20T15:00:00.000Z", "2027-01-20T16:00:00.000Z"])
  })

  it("cambio de fecha (00:00 de Chile): el snapshot diario va al día nuevo", async () => {
    const before = Date.parse("2027-01-20T23:45:00-03:00")
    const after = Date.parse("2027-01-21T00:05:00-03:00")
    const { repo, state } = makeMemoryOps({ participants: [participant("p1")] })
    expect((await runSnapshotJob({ cfg, nowMs: before, riot: fakeRiot(), repo, clock: () => before })).snapshotDate).toBe("2027-01-20")
    expect((await runSnapshotJob({ cfg, nowMs: after, riot: fakeRiot(), repo, clock: () => after })).snapshotDate).toBe("2027-01-21")
    expect([...state.daily.keys()].sort()).toEqual(["p1|2027-01-20", "p1|2027-01-21"])
  })

  it("errores de Riot por participante: parcial, la línea base queda en error (reintentable)", async () => {
    const now = START + 60_000
    const { repo, state } = makeMemoryOps({ now, participants: [participant("p1"), participant("p2")] })
    const riot = fakeRiot({ fail: (u) => (u.includes("puuid-p1") && u.includes("league") ? res({}, 503) : u.includes("ids?") ? res({}, 503) : null) })
    const r = await runSnapshotJob({ cfg, nowMs: now, riot, repo, clock: () => now })
    expect(r.failed).toBe(1)
    expect(r.errors.join()).not.toMatch(/puuid/i)
    expect(snapshotOutcome(r)).toMatchObject({ status: "incomplete", errorCode: "partial" })
    expect([...state.baselines.values()][0]).toMatchObject({ participantId: "p2", status: "error" })
    expect(r.baseline?.pendingAfter).toBe(2)
  })

  it("timeout / deadline: deja pendientes y continúa en la siguiente ejecución", async () => {
    const now = Date.parse("2027-01-20T12:00:00-03:00")
    const { repo } = makeMemoryOps({ now, participants: [participant("p1"), participant("p2"), participant("p3")] })
    let calls = 0
    const riot = fakeRiot({ fail: (u) => (u.includes("league") && ++calls > 1 ? new DeadlineReachedError() : null) })
    const r = await runSnapshotJob({ cfg, nowMs: now, riot, repo, clock: () => now })
    expect(r.incomplete).toBe(true)
    expect(r.pending).toEqual(["Alias p2", "Alias p3"])
    expect(snapshotOutcome(r)).toMatchObject({ status: "incomplete", errorCode: "deadline" })
  })

  it("clave expirada (401/403): aborta sin seguir consultando", async () => {
    const now = Date.parse("2027-01-20T12:00:00-03:00")
    const { repo } = makeMemoryOps({ now, participants: [participant("p1"), participant("p2")] })
    const riot = fakeRiot({ fail: () => new RiotAuthError(401) })
    const r = await runSnapshotJob({ cfg, nowMs: now, riot, repo, clock: () => now })
    expect(r.aborted).toBe("riot_key_invalid")
    expect(riot.urls).toHaveLength(1)
    expect(snapshotOutcome(r)).toMatchObject({ status: "failed", errorCode: "riot_key_invalid" })
  })

  it("línea base aprobada: no se vuelve a consultar el historial", async () => {
    const now = Date.parse("2027-01-20T12:00:00-03:00")
    const { repo } = makeMemoryOps({ now, participants: [participant("p1")] })
    await repo.saveBaseline({ eventKey: EVENT_KEY, participantId: "p1", status: "captured", capturedAt: null, tier: null, rank: null, lp: null, wins: null, losses: null, rankValue: null, reason: null, evidence: null, attempts: 1, approvedAt: null, approvedBy: null, locked: false })
    await repo.approveBaselines(EVENT_KEY, new Date(now).toISOString(), "Org")
    const riot = fakeRiot()
    const r = await runSnapshotJob({ cfg, nowMs: now, riot, repo, clock: () => now })
    expect(r.baseline?.active).toBe(false)
    expect(riot.urls.some((u) => u.includes("/ids?"))).toBe(false)
  })

  it("PUUID inválido para la clave (400): se re-resuelve una vez por Riot ID y se guarda", async () => {
    const now = Date.parse("2027-01-20T12:00:00-03:00")
    const { repo, state } = makeMemoryOps({ now, participants: [participant("p1")] })
    const riot = fakeRiot({
      fail: (u) => u.includes("entries/by-puuid/puuid-p1") ? res({}, 400) : u.includes("/accounts/by-riot-id/") ? res({ puuid: "nuevo" }) : null,
    })
    const r = await runSnapshotJob({ cfg, nowMs: now, riot, repo, clock: () => now })
    expect(r.saved).toBe(1)
    expect(state.puuids.get("p1")).toBe("nuevo")
  })
})

describe("Ciclo 9 — snapshot que reutiliza el rango guardado", () => {
  it("conserva la fecha real de obtención (captured_at) y no consulta Riot", async () => {
    const now = Date.parse("2027-01-20T12:00:00-03:00") // fuera del día de línea base
    const fetchedAt = now - 2 * 60 * 60_000 // rango obtenido hace 2 h (por la ingesta)
    storedRanks.value = new Map([["p1", { soloQ: { tier: "GOLD", rank: "I", lp: 33, wins: 5, losses: 4 }, checkedAtMs: fetchedAt }]])
    const { repo, state } = makeMemoryOps({ now, participants: [participant("p1")] })
    // Línea base ya aprobada: fuera de ella el snapshot puede reutilizar el rango.
    repo.listBaselines = async () => [{ participantId: "p1", locked: true } as Awaited<ReturnType<typeof repo.listBaselines>>[number]]
    const riot = fakeRiot()
    const r = await runSnapshotJob({ cfg, nowMs: now, riot, repo, clock: () => now })
    expect(r.reusedRanks).toBe(1)
    expect(riot.urls.filter((u) => u.includes("/league/"))).toHaveLength(0)
    const [cap] = [...state.captures.values()]
    expect(cap.slot).toBe("2027-01-20T15:00:00.000Z") // franja del snapshot
    expect(Date.parse(cap.capturedAt)).toBe(fetchedAt) // fecha real del dato, no la del snapshot
    expect(cap.lp).toBe(33)
  })

  it("rango guardado de más de 6 h: se consulta Riot y captured_at es la hora de la consulta", async () => {
    const now = Date.parse("2027-01-20T12:00:00-03:00")
    storedRanks.value = new Map([["p1", { soloQ: { tier: "GOLD", rank: "I", lp: 33, wins: 5, losses: 4 }, checkedAtMs: now - 7 * 60 * 60_000 }]])
    const { repo, state } = makeMemoryOps({ now, participants: [participant("p1")] })
    const r = await runSnapshotJob({ cfg, nowMs: now, riot: fakeRiot({ lp: 61 }), repo, clock: () => now })
    expect(r.reusedRanks).toBe(0)
    const [cap] = [...state.captures.values()]
    expect(Date.parse(cap.capturedAt)).toBe(now)
    expect(cap.lp).toBe(61)
  })
})
