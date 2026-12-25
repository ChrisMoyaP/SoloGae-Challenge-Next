import { describe, expect, it } from "vitest"
import type { MatchSummary, PlayerMatchesPage } from "@/types/MatchSummary"
import { mergeMatchPages } from "./matchPages"

const m = (id: string, ts: number): MatchSummary => ({
  matchId: id, win: true, championName: "Ahri", kills: 1, deaths: 1, assists: 1, duration: 1800, teamPosition: "",
  totalMinionsKilled: 0, item0: 0, item1: 0, item2: 0, item3: 0, item4: 0, item5: 0, killParticipation: null,
  neutralMinionsKilled: null, damageToChampions: null, damageToChampionsEstimated: false, damageTotal: null, damageTaken: null,
  maxDamageToChampions: null, maxDamageTaken: null, wardsPlaced: null, wardsKilled: null, visionScore: null,
  performance: { status: "insufficient", version: "v1", role: null, score: null, metrics: [], position: null, tied: false, distinctions: [] }, damagePerMinute: null, keystoneId: null, gameStartTimestamp: ts, participants: [],
})
const page = (matches: MatchSummary[], offset: number, total: number): PlayerMatchesPage => ({ matches, offset, limit: 10, total, hasMore: offset + matches.length < total })

describe("mergeMatchPages (OBS-07)", () => {
  it("vacío sin páginas", () => {
    expect(mergeMatchPages(undefined)).toEqual({ matches: [], total: 0 })
  })

  it("une páginas sin duplicados y de la más reciente a la más antigua", () => {
    const p1 = page([m("C", 300), m("B", 200)], 0, 3)
    // Llegó una partida nueva: la página 2 repite "B".
    const p2 = page([m("B", 200), m("A", 100)], 2, 4)
    const r = mergeMatchPages([p1, p2])
    expect(r.matches.map((x) => x.matchId)).toEqual(["C", "B", "A"])
    expect(r.total).toBe(4)
  })

  it("el total nunca es menor que lo cargado", () => {
    expect(mergeMatchPages([page([m("A", 1), m("B", 2)], 0, 1)]).total).toBe(2)
  })
})
