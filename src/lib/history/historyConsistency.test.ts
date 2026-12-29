import { describe, it, expect, beforeEach } from "vitest"
import { buildPerformanceSeries, resolvePeriodRange, type HistoryMatch } from "./performanceSeries"
import { aggregatePlayerStats } from "@/lib/challenges"
import { chileTs, match, resetMatchSeq, TEST_EVENT, toChallengeRows } from "../../../tests/fixtures/scenario"
import type { TournamentMatch } from "@/lib/matchRules"

/**
 * RF-63 — Escenario obligatorio de 5 días:
 * Día 1 (24-nov): snapshot. Días 2–4: sin snapshots. Día 5 (28-nov): la sincronización
 * recupera todas las partidas pendientes, que llegan desordenadas y una vez repetidas.
 */
const EVENT = { fromMs: TEST_EVENT.start.getTime(), toMs: TEST_EVENT.end.getTime() }

let all: TournamentMatch[]
beforeEach(() => {
  resetMatchSeq()
  all = [
    // Día 1 (24-nov): 2 partidas, una justo antes de medianoche.
    match({ at: "2026-11-24T15:00", win: true, k: 6, d: 2, a: 8, champ: "Ahri" }),
    match({ at: "2026-11-24T23:58", win: false, k: 2, d: 5, a: 3, champ: "Ahri" }),
    // Día 2 (25-nov): 3 partidas, una justo después de medianoche y un remake.
    match({ at: "2026-11-25T00:03", win: true, k: 9, d: 0, a: 7, champ: "Zed" }),
    match({ at: "2026-11-25T14:00", win: true, k: 4, d: 4, a: 4, champ: "Ahri" }),
    match({ at: "2026-11-25T18:00", win: false, k: 0, d: 0, a: 0, champ: "Ahri", duration: 190 }), // remake
    match({ at: "2026-11-25T21:00", win: true, k: 5, d: 1, a: 10, champ: "Ahri" }),
    // Día 3 (26-nov): sin partidas.
    // Día 4 (27-nov): 1 derrota.
    match({ at: "2026-11-27T20:00", win: false, k: 3, d: 6, a: 2, champ: "Lux" }),
    // Día 5 (28-nov): 2 victorias.
    match({ at: "2026-11-28T10:00", win: true, k: 7, d: 2, a: 5, champ: "Ahri" }),
    match({ at: "2026-11-28T11:00", win: true, k: 8, d: 1, a: 9, champ: "Ahri" }),
  ]
})

const SYNC_DAY5 = chileTs("2026-11-28T12:00")
const asHistory = (ms: TournamentMatch[]): HistoryMatch[] => ms.map((m) => ({ ...m }))
/** Llegada tras la sincronización: desordenada y con duplicados (re-ejecución). */
const recovered = () => asHistory([all[7], all[3], all[0], all[8], all[2], all[6], all[1], all[5], all[4], all[3], all[0]])

function daily(matches: HistoryMatch[], lastSyncMs = SYNC_DAY5) {
  return buildPerformanceSeries({
    matches,
    granularity: "day",
    range: { fromMs: chileTs("2026-11-24T00:00"), toMs: chileTs("2026-11-29T00:00") },
    event: EVENT,
    nowMs: SYNC_DAY5,
    lastSyncMs,
  })
}

describe("RF-63 histórico reconstruido desde partidas", () => {
  it("evolución diaria de los 5 días con días sin partidas, acumulados y racha", () => {
    const s = daily(recovered())
    expect(s.map((b) => b.key)).toEqual(["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"])
    expect(s.map((b) => b.games)).toEqual([2, 3, 0, 1, 2]) // el remake no cuenta
    expect(s.map((b) => b.status)).toEqual(["played", "played", "no_games", "played", "played"])
    expect(s.map((b) => b.cumGames)).toEqual([2, 5, 5, 6, 8])
    expect(s.map((b) => b.cumWins)).toEqual([1, 4, 4, 4, 6])
    expect(s.map((b) => b.wins - b.losses)).toEqual([0, 3, 0, -1, 2])
    expect(s.at(-1)?.cumWinrate).toBeCloseTo(75)
    // Racha: W L | W W (remake ignorado) W | — | L | W W → actual 2, mejor 3.
    expect(s.map((b) => b.streak)).toEqual([0, 3, 3, 0, 2])
    expect(s.at(-1)?.bestStreak).toBe(3)
  })

  it("evolución horaria dentro de un día (medianoche en su día real)", () => {
    const range = resolvePeriodRange("date", SYNC_DAY5, EVENT, "2026-11-25")
    const hours = buildPerformanceSeries({ matches: recovered(), granularity: "hour", range, event: EVENT, nowMs: SYNC_DAY5, lastSyncMs: SYNC_DAY5 })
    expect(hours).toHaveLength(24)
    expect(hours.filter((h) => h.games > 0).map((h) => [h.label, h.games])).toEqual([["00:00", 1], ["14:00", 1], ["21:00", 1]])
  })

  it("antes de la sincronización del día 5, los días 2–4 son 'sin información', no 'sin partidas'", () => {
    const onlyDay1 = asHistory(all.slice(0, 2))
    const s = daily(onlyDay1, chileTs("2026-11-25T00:00"))
    expect(s.map((b) => b.status)).toEqual(["played", "no_data", "no_data", "no_data", "no_data"])
  })

  it("repetir la sincronización no duplica y el resultado es idéntico", () => {
    expect(daily(recovered())).toEqual(daily([...recovered(), ...recovered()]))
  })

  it("histórico y estadísticas generales (desafíos) son consistentes", () => {
    const s = daily(recovered())
    const [stats] = aggregatePlayerStats(toChallengeRows({ alias: "A", gameName: "a" }, recovered() as TournamentMatch[]), { cfg: TEST_EVENT, nowMs: SYNC_DAY5 })
    const last = s.at(-1)!
    expect(stats.games).toBe(last.cumGames)
    expect(stats.wins).toBe(last.cumWins)
    expect(stats.kda).toBeCloseTo(last.cumKda!, 12)
    expect(stats.bestStreak).toBe(last.bestStreak)
    expect(stats.currentStreak).toBe(last.streak)
    expect(stats.perfectGames).toBe(1) // 9/0/7; el remake 0/0/0 no cuenta
  })
})
