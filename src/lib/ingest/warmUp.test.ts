import { beforeEach, expect, it, vi } from "vitest"
import { parseEventConfig } from "@/constants/events"
import type { RiotClient } from "./riotClient"

const queries: string[] = []
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray) => {
    const q = strings.join("?").replace(/\s+/g, " ").trim()
    queries.push(q)
    return Promise.resolve(q.includes("FROM participants p") ? [{ id: "p1", alias: "Ana", game_name: "Ana", tag_line: "LAS", puuid: "u1", region: "LA2", last_ts: null }] : [])
  },
}))
const { runIngestion } = await import("./runIngestion")

const cfg = parseEventConfig({ name: "SoloGae 2", start: "2027-01-15T21:00:00-03:00", end: "2027-02-14T21:00:00-03:00" })
const urls: string[] = []
const riot = {
  get: async (url: string) => {
    urls.push(url)
    if (url.includes("/spectator/")) return new Response("{}", { status: 404 })
    return new Response(JSON.stringify([{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "I", leaguePoints: 10, wins: 1, losses: 1 }]))
  },
} as unknown as RiotClient
const run = (iso: string) => runIngestion({ cfg, nowMs: Date.parse(iso), riot, clock: () => Date.parse(iso), live: true })

beforeEach(() => { queries.length = 0; urls.length = 0 })

it("19:59: ni Riot ni base de datos", async () => {
  expect((await run("2027-01-15T19:59:59-03:00")).status).toBe("skipped")
  expect([...urls, ...queries]).toEqual([])
})

it("20:00–21:00: prepara estado en vivo y rango sin listar ni guardar partidas", async () => {
  const r = await run("2027-01-15T20:00:00-03:00")
  expect(r).toMatchObject({ status: "ok", phase: "before", live: { checked: 1, ranksRefreshed: 1 }, incomplete: false })
  expect(urls.some((u) => u.includes("/match/"))).toBe(false)
  expect(queries.some((q) => q.includes("INTO match_participants"))).toBe(false)
})

it("21:00: ya lista partidas", async () => {
  await run("2027-01-15T21:00:00-03:00")
  expect(urls.some((u) => u.includes("/match/v5/"))).toBe(true)
})
