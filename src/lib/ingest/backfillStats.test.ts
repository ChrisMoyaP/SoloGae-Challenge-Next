import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], updates: [] as unknown[][], texts: [] as string[] }))
vi.mock("@/lib/db", () => {
  const tag = (s: TemplateStringsArray, ...v: unknown[]) => {
    const text = s.join("?")
    db.texts.push(text)
    if (text.includes("UPDATE")) { db.updates.push(v); return [{ match_id: v[2] }] }
    return Promise.resolve(db.rows)
  }
  return { default: Object.assign(tag, { transaction: async (fn: (tx: typeof tag) => unknown[]) => fn(tag) }) }
})

import { runStatsBackfill } from "./backfillStats"
import { DeadlineReachedError, RiotAuthError, type RiotClient } from "./riotClient"

const TS = 1766000000000
const members = Array.from({ length: 10 }, (_, i) => ({ puuid: `viejo${i}`, championName: `C${i}`, teamId: i < 5 ? 100 : 200, name: `N${i}` }))
const row = (match_id: string, participant_id: string, own = 0) => ({ match_id, participant_id, champion_name: `C${own}`, team_id: own < 5 ? 100 : 200, game_start_timestamp: String(TS), participants_json: members })
const detail = (matchId: string, ts = TS) => ({
  metadata: { matchId },
  info: { gameStartTimestamp: ts, participants: members.map((m, i) => ({ ...m, puuid: `nuevo${i}`, kills: i, visionScore: 0, neutralMinionsKilled: 4, wardsPlaced: 9 })) },
})
const riotWith = (fn: (id: string) => Response) => {
  const get = vi.fn(async (url: string) => fn(url.split("/").at(-1)!))
  return { get } satisfies RiotClient
}
const ok = (id: string) => new Response(JSON.stringify(detail(id)))

beforeEach(() => { db.rows = []; db.updates = []; db.texts = [] })

describe("runStatsBackfill", () => {
  it("consulta una vez la partida compartida y completa las dos filas sin tocar otras columnas", async () => {
    db.rows = [row("LA2_1", "a", 0), row("LA2_1", "b", 7), row("LA2_2", "a", 0)]
    const riot = riotWith(ok)
    const r = await runStatsBackfill({ riot, maxMatches: 50 })
    expect(riot.get).toHaveBeenCalledTimes(2)
    expect(r).toMatchObject({ pendingMatches: 2, recoveredMatches: 2, updatedRows: 3, failed: [], incomplete: false })
    const second = JSON.parse(db.updates[1][0] as string)
    expect(second).toHaveLength(10)
    expect(second[7]).toMatchObject({ puuid: "viejo7", name: "N7", stats: { kills: 7, visionScore: 0, deaths: null, own: { wardsPlaced: 9 } } })
    expect(second[0].stats).not.toHaveProperty("own")
    expect(db.texts.some((t) => /INSERT|DELETE|rank_snapshots|lp/.test(t))).toBe(false)
    expect(db.texts.filter((t) => t.includes("UPDATE")).every((t) => /SET participants_json = \?::jsonb, end_context = \?::jsonb\s+WHERE/.test(t))).toBe(true)
  })

  it("procesa por lotes y se detiene sin perder avance al agotarse el cupo", async () => {
    db.rows = [row("LA2_1", "a"), row("LA2_2", "a"), row("LA2_3", "a")]
    expect(await runStatsBackfill({ riot: riotWith(ok), maxMatches: 2 })).toMatchObject({ recoveredMatches: 2, incomplete: true })
    const stops = riotWith((id) => { if (id === "LA2_2") throw new DeadlineReachedError(); return ok(id) })
    expect(await runStatsBackfill({ riot: stops, maxMatches: 9 })).toMatchObject({ recoveredMatches: 1, incomplete: true })
  })

  it("404 o detalle que no corresponde: se informa y no se escribe; clave rechazada: se detiene", async () => {
    db.rows = [row("LA2_1", "a"), row("LA2_2", "a")]
    const riot = riotWith((id) => id === "LA2_1" ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(detail(id, TS + 1))))
    const r = await runStatsBackfill({ riot, maxMatches: 9 })
    expect(r.failed).toEqual([{ matchId: "LA2_1", reason: "http_404" }, { matchId: "LA2_2", reason: "detalle_no_coincide" }])
    expect(db.updates).toHaveLength(0)
    await expect(runStatsBackfill({ riot: riotWith(() => { throw new RiotAuthError(403) }), maxMatches: 9 })).rejects.toThrow(RiotAuthError)
  })
})
