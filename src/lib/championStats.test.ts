import { describe, expect, it, vi } from "vitest"
vi.mock("@/lib/db", () => ({ default: vi.fn() }))
import { buildChampionStats, type ChampionAveragesRow, type ChampionTotalsRow } from "./championStats"

const total = (participant_id: string, wins: number, games: number, champion_name = "Ahri"): ChampionTotalsRow =>
  ({ participant_id, alias: participant_id, game_name: participant_id, tag_line: "SIM", champion_name, games, wins, kills: 10, deaths: 5, assists: 10 })
const own = (extra: Partial<ChampionAveragesRow> = {}): ChampionAveragesRow =>
  ({ champion_name: "Ahri", games: 4, avg_cs_per_min: 7, avg_gold_per_min: 400, penta_kills: 1, penta_games: 4, ...extra })

describe("buildChampionStats", () => {
  it("el puesto compara solo a quienes jugaron ese campeón: victorias, win rate y KDA", () => {
    const totals = [total("a", 5, 10), total("yo", 3, 4), total("b", 3, 6), total("c", 99, 99, "Zed")]
    expect(buildChampionStats("yo", [own()], totals)[0]).toMatchObject({ position: 2, players: 3, pentaKills: 1, pentaKillsPartial: false })
    // Los rivales se listan por puesto, incluido el propio participante.
    expect(buildChampionStats("yo", [own()], totals)[0].standings.map((s) => [s.position, s.alias, s.kda])).toEqual([[1, "a", 4], [2, "yo", 4], [3, "b", 4]])
  })

  it("un empate total comparte puesto", () => {
    expect(buildChampionStats("yo", [own()], [total("yo", 3, 4), total("a", 3, 4)])[0].position).toBe(1)
    expect(buildChampionStats("yo", [own()], [total("yo", 3, 4), total("a", 3, 4), total("b", 1, 4)])[0].standings.map((s) => s.position)).toEqual([1, 1, 3])
  })

  it("pentakills sin guardar es desconocido, no 0; con datos parciales lo indica", () => {
    expect(buildChampionStats("yo", [own({ penta_kills: null, penta_games: 0 })], [])[0]).toMatchObject({ pentaKills: null, position: null })
    expect(buildChampionStats("yo", [own({ penta_kills: 0, penta_games: 1 })], [])[0]).toMatchObject({ pentaKills: 0, pentaKillsPartial: true })
  })
})
