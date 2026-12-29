import { describe, expect, it } from "vitest"
import { observeParticipant } from "./riot"
import type { RiotClient } from "@/lib/ingest/riotClient"

/** RF-C6-14 — Lectura en Riot para la captura del cierre (cliente simulado, sin red). */
const END = Date.parse("2027-02-16T00:00:00-03:00")
const NOW = END + 30 * 60_000

function client(routes: Record<string, { status?: number; body?: unknown }>): RiotClient & { urls: string[] } {
  const urls: string[] = []
  return {
    urls,
    async get(url: string) {
      urls.push(url)
      const key = Object.keys(routes).find((k) => url.includes(k))
      const r = key ? routes[key] : { status: 404, body: {} }
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 })
    },
  }
}

const league = [{ queueType: "RANKED_SOLO_5x5", tier: "MASTER", rank: "I", leaguePoints: 88, wins: 200, losses: 150 }]

describe("RF-C6-14 — observeParticipant", () => {
  it("consulta partida en curso, partidas posteriores y previas al cierre, y la liga; sin caché de 30 s", async () => {
    const c = client({
      "/spectator/v5/": { status: 404 },
      [`startTime=${END / 1000}`]: { body: [] },
      [`endTime=${END / 1000}`]: { body: ["LA2_7"] },
      "/matches/LA2_7": { body: { info: { gameStartTimestamp: END - 40 * 60_000, gameEndTimestamp: END - 5 * 60_000 } } },
      "/league/v4/entries/by-puuid/": { body: league },
    })
    const r = await observeParticipant(c, { puuid: "pu", platform: "LA2" }, END, NOW)
    expect(r).toEqual({
      ok: true,
      observation: {
        activeGame: null, postCloseMatchIds: [], lastPreCloseMatch: { id: "LA2_7", endMs: END - 5 * 60_000 },
        soloQ: { tier: "MASTER", rank: "I", lp: 88, wins: 200, losses: 150 },
      },
    })
    expect(c.urls.every((u) => u.startsWith("https://"))).toBe(true)
    expect(c.urls.some((u) => u.includes("americas.api.riotgames.com"))).toBe(true)
    expect(c.urls.some((u) => u.includes("queue=420"))).toBe(true)
  })

  it("detecta la partida en curso y las partidas posteriores al cierre", async () => {
    const c = client({
      "/spectator/v5/": { body: { gameQueueConfigId: 420, gameStartTime: END + 60_000 } },
      [`startTime=${END / 1000}`]: { body: ["LA2_9"] },
      [`endTime=${END / 1000}`]: { body: [] },
      "/league/v4/entries/by-puuid/": { body: [] },
    })
    const r = await observeParticipant(c, { puuid: "pu", platform: "LA2" }, END, NOW)
    expect(r.ok && r.observation.activeGame).toEqual({ queueId: 420, startMs: END + 60_000 })
    expect(r.ok && r.observation.postCloseMatchIds).toEqual(["LA2_9"])
    expect(r.ok && r.observation.soloQ).toBeNull()
  })

  it("sin PUUID → error permanente; Riot 503 → error transitorio", async () => {
    expect(await observeParticipant(client({}), { puuid: null, platform: "LA2" }, END, NOW)).toMatchObject({ ok: false, permanent: true })
    const r = await observeParticipant(client({ "/spectator/v5/": { status: 503 } }), { puuid: "pu", platform: "LA2" }, END, NOW)
    expect(r).toEqual({ ok: false, permanent: false, reason: "Riot respondió 503" })
  })
})
