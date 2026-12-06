import { describe, expect, it } from "vitest"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import { availableRegions, computeGlobalPositions, matchesRegionFilter, participantKey } from "./rankingPositions"

function row(alias: string, region?: string): ParticipantRow {
  return {
    base: { alias, gameName: alias, tagLine: "T", twitch: "", region },
    data: { puuid: "", riotId: `${alias}#T`, soloQ: null },
    online: false, lpToday: null, role: null, streak: [], lpUpDays: 0, lpDownDays: 0, inGame: false,
    tournament: { games: 0, wins: 0, losses: 0 },
  }
}

const rows = [row("A", "EUW1"), row("B"), row("C", "KR"), row("D", "LA2")]

describe("rankingPositions (RF-03)", () => {
  it("asigna posiciones globales según el orden unificado, sin importar el servidor", () => {
    const pos = computeGlobalPositions(rows)
    expect(pos.get(participantKey(rows[0].base))).toBe(1)
    expect(pos.get(participantKey(rows[2].base))).toBe(3)
  })

  it("filtrar por región no altera la posición global", () => {
    const pos = computeGlobalPositions(rows)
    const las = rows.filter((r) => matchesRegionFilter(r, "LA2"))
    expect(las.map((r) => r.base.alias)).toEqual(["B", "D"])
    expect(las.map((r) => pos.get(participantKey(r.base)))).toEqual([2, 4])
  })

  it("acepta abreviaturas y 'ALL'", () => {
    expect(rows.filter((r) => matchesRegionFilter(r, "LAS"))).toHaveLength(2)
    expect(rows.filter((r) => matchesRegionFilter(r, "ALL"))).toHaveLength(4)
    expect(rows.filter((r) => matchesRegionFilter(r, "euw"))).toHaveLength(1)
  })

  it("lista solo los servidores presentes", () => {
    expect(availableRegions(rows)).toEqual(["LA2", "EUW1", "KR"])
    expect(availableRegions([])).toEqual([])
  })
})
