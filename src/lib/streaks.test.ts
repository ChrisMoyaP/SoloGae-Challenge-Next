import { describe, it, expect, beforeEach } from "vitest"
import { computeStreaks, summarizeStreaks } from "./streaks"
import { isExcusedLoss, isOwnRemake, streakTimeline, validTournamentMatches } from "./matchRules"
import { match, resetMatchSeq, sequence } from "../../tests/fixtures/scenario"

const summary = (ms: Parameters<typeof validTournamentMatches>[0]) => summarizeStreaks(validTournamentMatches(ms))

describe("rachas (RF-69)", () => {
  beforeEach(() => resetMatchSeq())

  it("bloques distintos: mejor, segunda y actual", () => {
    const s = summary(sequence("WWWLWWLWWWWL", "2026-11-24T10:00"))
    expect(s.best?.length).toBe(4)
    expect(s.second?.length).toBe(3)
    expect(s.history.map((b) => b.length)).toEqual([3, 2, 4])
    expect(s.current).toBe(0)
  })

  it("los remakes no suman ni cortan; la derrota corta", () => {
    const s = summary(sequence("WWRWWLW", "2026-11-24T10:00"))
    expect(s.best?.length).toBe(4)
    expect(s.current).toBe(1)
    expect(s.best?.active).toBe(false)
    expect(s.history.at(-1)?.active).toBe(true)
  })

  it("rendición por un compañero AFK: ni suma ni corta; si el AFK fue el participante, corta", () => {
    const end = { surrender: true, earlySurrender: false, ownAfk: false, teammateAfk: true, teamGriefEnd: false, ownGriefEnd: false }
    const streakWith = (excusedLoss: boolean) => {
      const ms = sequence("WWLWW", "2026-11-24T10:00")
      ms[2].excusedLoss = excusedLoss
      return summary(ms)
    }
    expect(isExcusedLoss(false, 540, end)).toBe(true)
    expect(streakWith(true)).toMatchObject({ current: 4, best: { length: 4 }, second: null })
    expect(streakWith(false)).toMatchObject({ current: 2, best: { length: 2 } })

    expect(isExcusedLoss(false, 540, { ...end, ownAfk: true })).toBe(false)
    expect(isExcusedLoss(false, 1900, { ...end, surrender: false })).toBe(false) // jugada hasta el final
    expect(isExcusedLoss(false, 1900, { ...end, teammateAfk: false })).toBe(false) // rendición normal
    expect(isExcusedLoss(false, 900, { ...end, teammateAfk: false, teamGriefEnd: true })).toBe(true)
    expect(isExcusedLoss(false, 900, { ...end, teamGriefEnd: true, ownGriefEnd: true })).toBe(false)
    expect(isExcusedLoss(true, 540, end)).toBe(false)
    // Sin datos no se asume nada: derrota normal.
    expect(isExcusedLoss(false, 540, null)).toBe(false)
    expect(isExcusedLoss(false, 540, { ...end, ownAfk: null })).toBe(false)
  })

  it("remake provocado por el participante: corta la racha y no cuenta como partida, aunque Riot informe win", () => {
    const end = { surrender: false, earlySurrender: true, ownAfk: true, teammateAfk: false, teamGriefEnd: false, ownGriefEnd: false }
    expect(isOwnRemake(86, end)).toBe(true)
    expect(isOwnRemake(86, { ...end, ownAfk: false, teammateAfk: true })).toBe(false)
    expect(isOwnRemake(86, null)).toBe(false)
    expect(isOwnRemake(1800, end)).toBe(false)
    for (const win of [true, false]) {
      const ms = sequence("WWRWWW", "2026-11-24T10:00")
      ms[2] = { ...ms[2], win, ownRemake: true }
      expect(validTournamentMatches(ms)).toHaveLength(5)
      const s = summarizeStreaks(streakTimeline(ms))
      expect(s.history.map((b) => b.length)).toEqual([2, 3])
      expect(summarizeStreaks(streakTimeline(ms.slice(0, 3))).current).toBe(0)
    }
  })

  it("partidas desordenadas o recuperadas después se ordenan por timestamp real", () => {
    const ms = sequence("WWLWWW", "2026-11-24T10:00")
    const shuffled = [ms[5], ms[2], ms[0], ms[4], ms[1], ms[3]]
    const s = summary(shuffled)
    expect(s.best?.length).toBe(3)
    expect(s.second?.length).toBe(2)
    expect(s.current).toBe(3)
  })

  it("la segunda racha nunca es una subsecuencia de la mejor", () => {
    const s = summary(sequence("WWWWW", "2026-11-24T10:00"))
    expect(s.best?.length).toBe(5)
    expect(s.second).toBeNull()
  })

  it("varias rachas de igual longitud máxima: la mejor es la de mayor KDA; la otra es la segunda", () => {
    const lowKda = sequence("WWW", "2026-11-24T10:00", { k: 1, d: 5, a: 1 })
    const loss = [match({ at: "2026-11-24T13:00", win: false })]
    const highKda = sequence("WWW", "2026-11-24T14:00", { k: 10, d: 1, a: 10 })
    const s = summary([...lowKda, ...loss, ...highKda])
    expect(s.best?.length).toBe(3)
    expect(s.best?.kda).toBeCloseTo(60 / 3)
    expect(s.second?.length).toBe(3)
    expect(s.second?.kda).toBeCloseTo(6 / 15)
  })

  it("KDA y partidas perfectas dentro de la racha", () => {
    const s = summary([
      match({ at: "2026-11-24T10:00", win: true, k: 5, d: 0, a: 5 }),
      match({ at: "2026-11-24T11:00", win: true, k: 2, d: 2, a: 0 }),
    ])
    expect(s.best?.perfectGames).toBe(1)
    expect(s.best?.kda).toBe(6)
    expect(s.best?.matchIds).toHaveLength(2)
  })

  it("sin partidas", () => {
    expect(summarizeStreaks([])).toEqual({ current: 0, best: null, second: null, history: [] })
  })

  it("computeStreaks (compatibilidad)", () => {
    expect(computeStreaks([{ ts: 2, matchId: "b", win: true }, { ts: 1, matchId: "a", win: true }, { ts: 3, matchId: "c", win: false }])).toEqual({ best: 2, current: 0 })
  })
})
