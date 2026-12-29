import { describe, expect, it } from "vitest"
import type { HistoryMatch } from "@/lib/history/performanceSeries"
import { groupMatches } from "./playStats"

const match = (championName: string, win: boolean, extra: Partial<HistoryMatch> = {}): HistoryMatch =>
  ({ matchId: String(Math.random()), ts: 1, win, kills: 4, deaths: 2, assists: 6, championName, teamPosition: "MIDDLE", duration: 1800, ...extra })

describe("groupMatches", () => {
  it("agrupa por campeón, sin remakes, del más al menos jugado", () => {
    const rows = groupMatches([match("Zed", true), match("Ahri", true), match("Ahri", false, { kills: 8, deaths: 0 }), match("Ahri", false, { duration: 200 })], "championName")
    expect(rows.map((r) => [r.name, r.games, r.winrate])).toEqual([["Ahri", 2, 50], ["Zed", 1, 100]])
    expect(rows[0]).toMatchObject({ avgKills: 6, avgDeaths: 1, avgAssists: 6, kda: 12 })
  })

  it("los roles omiten las partidas sin posición", () => {
    const rows = groupMatches([match("Ahri", true), match("Ahri", true, { teamPosition: "" }), match("Ahri", true, { teamPosition: null })], "teamPosition")
    expect(rows.map((r) => [r.name, r.games])).toEqual([["MIDDLE", 1]])
  })
})
