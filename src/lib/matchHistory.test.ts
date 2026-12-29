import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/db", () => ({ default: vi.fn() }))

import { toMatchSummary, type StoredMatchRow } from "./matchHistory"
import type { OwnPlayerStats, StoredPlayerStats, StoredTeamMember } from "./publicDto"

const stats = (o: Partial<StoredPlayerStats> = {}) => ({ totalDamageDealtToChampions: 10000, totalDamageTaken: 20000, ...o }) as StoredPlayerStats
const members = (own?: Partial<StoredPlayerStats>, withStats = true): StoredTeamMember[] =>
  Array.from({ length: 10 }, (_, i) => ({
    puuid: `p${i}`, championName: i === 0 ? "Ahri" : `C${i}`, teamId: i < 5 ? 100 : 200, name: `N${i}`,
    ...(withStats ? { stats: stats(i === 0 ? own : { totalDamageDealtToChampions: 1000 * i, totalDamageTaken: 3000 * i }) } : {}),
  }))
const row = (o: Partial<StoredMatchRow> = {}): StoredMatchRow => ({
  match_id: "LA2_1", game_start_timestamp: "1766000000000", game_duration: 1800, champion_name: "Ahri", win: true, kills: 3, deaths: 1, assists: 9,
  team_id: 100, team_position: "MIDDLE", total_minions_killed: 200, kill_participation: 0.5, damage_per_minute: 700, keystone_id: null,
  item0: 1, item1: 0, item2: 0, item3: 0, item4: 0, item5: 0, participants_json: members({}, false), ...o,
})

describe("toMatchSummary", () => {
  it("partida antigua: lo no guardado es null, el daño a campeones se recupera como aproximado y no hay referencia", () => {
    const m = toMatchSummary(row())
    expect(m).toMatchObject({
      damageToChampions: 21000, damageToChampionsEstimated: true, damageTaken: null, damageTotal: null, wardsPlaced: null, wardsKilled: null,
      visionScore: null, neutralMinionsKilled: null, maxDamageToChampions: null, maxDamageTaken: null, performance: { status: "insufficient", score: null, position: null, distinctions: [] },
    })
    expect(m.item6).toBeUndefined()
    // Del propio se conoce el K/D/A de la fila; de los demás no se inventa nada.
    expect(m.participants[0]).toMatchObject({ isOwn: true, kills: 3, deaths: 1, assists: 9, cs: null, score: null })
    expect(m.participants[1]).toMatchObject({ isOwn: false, kills: null, deaths: null, assists: null, cs: null, status: "insufficient", score: null, position: null })
  })

  it("sin daño por minuto tampoco se inventa el total", () => {
    expect(toMatchSummary(row({ damage_per_minute: null }))).toMatchObject({ damageToChampions: null, damageToChampionsEstimated: false, damagePerMinute: null })
  })

  it("partida nueva: usa los valores exactos, conserva los ceros y toma el máximo de los diez", () => {
    const m = toMatchSummary(row({ participants_json: members({ totalDamageDealtToChampions: 15000, totalDamageTaken: 9000, neutralMinionsKilled: 0, own: { wardsPlaced: 0, wardsKilled: 0, items: [1, 0, 0, 0, 0, 0, 3340] } as unknown as OwnPlayerStats }) }))
    expect(m).toMatchObject({
      damageToChampions: 15000, damageToChampionsEstimated: false, damageTaken: 9000, wardsPlaced: 0, wardsKilled: 0, neutralMinionsKilled: 0,
      item6: 3340, maxDamageToChampions: 15000, maxDamageTaken: 27000,
    })
    expect(JSON.stringify(m)).not.toContain("puuid")
    expect(m.participants[0]).toMatchObject({ championName: "Ahri", teamId: 100, name: "N0", isOwn: true })
  })

  it("si falta el dato de un jugador no hay referencia de comparación", () => {
    const list = members({})
    list[7].stats = stats({ totalDamageTaken: null })
    expect(toMatchSummary(row({ participants_json: JSON.stringify(list) }))).toMatchObject({ maxDamageTaken: null, maxDamageToChampions: 10000 })
  })

  it("SoloGae Score: usa CS con monstruos y publica la comparativa de los diez, igual a la nota propia", () => {
    const roles = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]
    const list = members({}).map((p, i): StoredTeamMember => ({
      ...p, stats: stats({ teamPosition: roles[i % 5], kills: 4, deaths: 4, assists: 4, totalMinionsKilled: 20, neutralMinionsKilled: i === 1 ? 160 : 0, totalDamageDealtToChampions: 12000, visionScore: 20 }),
    }))
    const jungle = { champion_name: "C1", team_position: "JUNGLE", total_minions_killed: 20, kills: 4, deaths: 4, assists: 4, participants_json: list }
    const lost = toMatchSummary(row({ ...jungle, win: false }))
    expect(lost.performance).toMatchObject({ status: "final", role: "JUNGLE", position: 1, distinctions: ["MVP", "ACE"] })
    expect(lost.performance.metrics.find((x) => x.metric === "farm")?.value).toBe(6)
    const won = toMatchSummary(row({ ...jungle, win: true })).performance
    expect(won).toMatchObject({ score: lost.performance.score, distinctions: ["MVP"] })
    // Solo lo necesario de cada jugador: ni PUUID ni el resto de sus estadísticas.
    expect(lost.participants.every((x) => Object.keys(x).join() === "championName,teamId,name,isOwn,kills,deaths,assists,cs,status,score,position,tied,distinctions")).toBe(true)
    const { score, position, distinctions } = lost.performance
    expect(lost.participants.filter((x) => x.isOwn)).toEqual([expect.objectContaining({ championName: "C1", kills: 4, deaths: 4, assists: 4, cs: 180, score, position, distinctions })])
    expect(lost.participants.every((x) => x.position !== null && x.score !== null)).toBe(true)
    expect(toMatchSummary(row({ ...jungle, game_duration: 200 })).performance.status).toBe("remake")
  })
})
