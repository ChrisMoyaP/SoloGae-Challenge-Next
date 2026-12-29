import { describe, it, expect, beforeEach } from "vitest"
import {
  aggregatePlayerStats,
  bestSpecialistChampion,
  buildChallenges,
  constantTiedLeaders,
  KDA_MIN_VALID_GAMES,
  isPrizeEligible,
  rankKda,
  rankSpecialist,
  rankStreak,
  riotIdKey,
  type ChallengeMatchRow,
} from "./challenges"
import { validTournamentMatches } from "./matchRules"
import type { TournamentMatch } from "./matchRules"
import { champGames, chileTs, manyGames, match, resetMatchSeq, sequence, TEST_EVENT, toChallengeRows } from "../../tests/fixtures/scenario"

const AFTER_END = chileTs("2026-12-02T12:00")
const DURING = chileTs("2026-11-29T12:00")

function players(defs: { alias: string; matches: TournamentMatch[]; status?: string; prizeEligible?: boolean; twitch?: string | null }[], nowMs = AFTER_END) {
  const rows: ChallengeMatchRow[] = defs.flatMap((d) =>
    toChallengeRows({ alias: d.alias, gameName: d.alias.toLowerCase(), status: d.status, prizeEligible: d.prizeEligible, twitch: d.twitch }, d.matches),
  )
  return aggregatePlayerStats(rows, { cfg: TEST_EVENT, nowMs })
}

const order = (list: { alias: string }[]) => list.map((s) => s.alias)
const positions = (list: { alias: string; position: number }[]) => list.map((s) => `${s.alias}:${s.position}`)

beforeEach(() => resetMatchSeq())

describe("agregación por participante", () => {
  it("incluye participantes sin partidas y descarta remakes, duplicados y fuera de periodo", () => {
    const ms = sequence("WWLR", "2026-11-24T10:00")
    const [a, b] = players([
      { alias: "A", matches: [...ms, ms[0], match({ at: "2026-12-01T10:00", win: true })] },
      { alias: "B", matches: [] },
    ])
    expect(a).toMatchObject({ games: 3, wins: 2, losses: 1, bestStreak: 2, currentStreak: 0 })
    expect(b).toMatchObject({ games: 0, kda: 0, perfectRate: null, specialist: null, best: null })
    expect(a.key).toBe(riotIdKey("a", "TST"))
  })

  it("elegibilidad: retirado, descalificado o sin derecho a premios no opta; suspendido sí (no definido)", () => {
    const ps = players([
      { alias: "Activo", matches: sequence("W", "2026-11-24T10:00") },
      { alias: "Retirado", matches: sequence("W", "2026-11-24T11:00"), status: "withdrawn" },
      { alias: "Descalificado", matches: sequence("W", "2026-11-24T12:00"), status: "disqualified" },
      { alias: "SinPremio", matches: sequence("W", "2026-11-24T13:00"), prizeEligible: false },
      { alias: "MarcaHistorica", matches: sequence("W", "2026-11-24T14:00"), twitch: "RETIRADO" },
      { alias: "Suspendido", matches: sequence("W", "2026-11-24T15:00"), status: "suspended" },
      { alias: "Raro", matches: sequence("W", "2026-11-24T16:00"), status: "valor-desconocido" },
    ])
    expect(ps.filter(isPrizeEligible).map((p) => p.alias)).toEqual(["Activo", "Suspendido", "Raro"])
    expect(order(rankStreak(ps))).toEqual(["Activo", "Raro", "Suspendido"])
  })
})

describe("Especialista (RF-66 / RF-C6-03: sin mínimo de partidas)", () => {
  it("evalúa todos los campeones sin mínimo y elige por victorias → WR → KDA (no el más jugado)", () => {
    const valid = validTournamentMatches([
      ...champGames(60, 40, "Ahri"), // 40 V, 66,7 %
      ...champGames(50, 40, "Zed"), // 40 V, 80 %
      ...champGames(49, 45, "Lux"), // más victorias con 49 partidas: ahora gana (sin mínimo de 50)
      ...champGames(120, 30, "Jinx"), // el más jugado, menos victorias
    ])
    expect(bestSpecialistChampion(valid)?.championName).toBe("Lux")
  })

  it("con menos de 50 partidas con el campeón también compite: 49, 50 y 51 se ordenan solo por victorias", () => {
    const ps = players([
      { alias: "P49", matches: champGames(49, 49, "Ahri") },
      { alias: "P50", matches: champGames(50, 20, "Zed") },
      { alias: "P51", matches: champGames(51, 21, "Lux") },
      { alias: "P3", matches: champGames(3, 3, "Jinx") },
    ])
    expect(positions(rankSpecialist(ps))).toEqual(["P49:1", "P51:2", "P50:3", "P3:4"])
  })

  it("sin victorias no aparece en la clasificación (requiere al menos una victoria)", () => {
    const ps = players([{ alias: "SinVictorias", matches: champGames(12, 0, "Ahri") }, { alias: "Una", matches: champGames(1, 1, "Zed") }])
    expect(ps.find((p) => p.alias === "SinVictorias")?.specialist).toMatchObject({ championName: "Ahri", wins: 0 })
    expect(order(rankSpecialist(ps))).toEqual(["Una"])
  })

  it("partidas repartidas entre varios campeones: cuenta el campeón con más victorias", () => {
    const ps = players([{ alias: "Variado", matches: [...champGames(45, 30, "Ahri"), ...champGames(40, 30, "Zed"), ...champGames(30, 20, "Lux")] }])
    expect(ps[0].games).toBe(115)
    expect(ps[0].specialist).toMatchObject({ championName: "Zed", wins: 30, games: 40 }) // mismo nº de victorias, mejor WR
    expect(rankSpecialist(ps)[0]).toMatchObject({ alias: "Variado", value: 30 })
  })

  it("clasificación general con los mismos criterios, posiciones compartidas y diferencia en victorias", () => {
    const ps = players([
      { alias: "MasVictorias", matches: champGames(60, 40, "Ahri") }, // 40 V
      { alias: "MejorWR", matches: champGames(50, 39, "Zed") }, // 39 V, 78 %
      { alias: "PeorWR", matches: champGames(60, 39, "Lux") }, // 39 V, 65 %
      { alias: "MejorKDA", matches: champGames(60, 30, "Jinx", { k: 10, d: 1, a: 5 }) },
      { alias: "PeorKDA", matches: champGames(60, 30, "Jinx", { k: 2, d: 2, a: 2 }) },
      { alias: "EmpateTotalA", matches: champGames(50, 20, "Ezreal") },
      { alias: "EmpateTotalB", matches: champGames(50, 20, "Ezreal") },
      { alias: "Pocas", matches: champGames(49, 45, "Ahri") }, // 45 V con 49 partidas: lidera
      { alias: "SinPartidas", matches: [] },
    ])
    const standings = rankSpecialist(ps)
    expect(positions(standings)).toEqual([
      "Pocas:1", "MasVictorias:2", "MejorWR:3", "PeorWR:4", "MejorKDA:5", "PeorKDA:6", "EmpateTotalA:7", "EmpateTotalB:7",
    ])
    expect(standings.find((s) => s.alias === "MasVictorias")?.gapToLeader).toBe(5)
    expect(standings.filter((s) => s.tied).map((s) => s.alias)).toEqual(["EmpateTotalA", "EmpateTotalB"])
  })

  it("partidas recuperadas retroactivamente cambian el resultado al recalcular", () => {
    const base = champGames(50, 30, "Ahri")
    const rival = champGames(50, 31, "Zed")
    expect(order(rankSpecialist(players([{ alias: "A", matches: base }, { alias: "B", matches: rival }])))).toEqual(["B", "A"])
    const recovered = champGames(2, 2, "Ahri", { fromDay: 7 })
    expect(order(rankSpecialist(players([{ alias: "A", matches: [...base, ...recovered] }, { alias: "B", matches: rival }])))).toEqual(["A", "B"])
    const losses = champGames(5, 0, "Ahri")
    expect(order(rankSpecialist(players([{ alias: "C", matches: losses }])))).toEqual([])
    expect(order(rankSpecialist(players([{ alias: "C", matches: [...losses, ...champGames(1, 1, "Ahri", { fromDay: 7 })] }])))).toEqual(["C"])
  })
})

describe("Mejor KDA (RF-67)", () => {
  it("RF-C6-04: requiere al menos 100 partidas: 99 no opta; 100 y 101 sí; informa cuántas faltan", () => {
    expect(KDA_MIN_VALID_GAMES).toBe(100)
    const ps = players([
      { alias: "P99", matches: manyGames(99, { k: 20, d: 1, a: 20 }) },
      { alias: "P100", matches: manyGames(100, { k: 20, d: 1, a: 20 }) },
      { alias: "P101", matches: manyGames(101, { k: 3, d: 3, a: 3 }) },
      { alias: "P85", matches: manyGames(85) },
    ])
    const { standings, pending } = rankKda(ps)
    expect(order(standings)).toEqual(["P100", "P101"])
    expect(pending.map((p) => [p.alias, p.remaining])).toEqual([["P99", 1], ["P85", 15]])
  })

  it("KDA acumulado con precisión completa; desempate por partidas perfectas; luego empate compartido", () => {
    // Mismo KDA acumulado (2.0) con distinta cantidad de partidas perfectas.
    const perfect = (n: number) => Array.from({ length: n }, (_, i) => match({ at: `2026-11-30T${String(10 + i).padStart(2, "0")}:00`, win: true, k: 2, d: 0, a: 0 }))
    const filler = (deathsTotal: number, games: number) => manyGames(games, { k: 0, d: 0, a: 0 }).map((m, i) => ({ ...m, deaths: i < deathsTotal ? 1 : 0, kills: i < deathsTotal ? 2 : 0 }))
    const a = [...filler(98, 99), ...perfect(2)] // K = 196 + 4 = 200, D = 98 → 2.0408…
    const b = [...filler(99, 100), ...perfect(1)] // K = 198 + 2 = 200, D = 99 → 2.0202…
    const c = [...filler(100, 101)] // K = 200, D = 100 → 2.0, 0 perfectas
    const d = [...filler(98, 99), ...perfect(2)] // idéntico a A
    const e = [...filler(100, 100), ...perfect(1)].map((m) => ({ ...m })) // K = 202, D = 100 → 2.02 > 2.0
    const ps = players([
      { alias: "A", matches: a }, { alias: "B", matches: b }, { alias: "C", matches: c }, { alias: "D", matches: d }, { alias: "E", matches: e },
    ])
    const { standings } = rankKda(ps)
    expect(positions(standings)).toEqual(["A:1", "D:1", "B:3", "E:4", "C:5"])
    expect(standings[0].tied).toBe(true)
  })

  it("desempate por partidas perfectas cuando el KDA acumulado es idéntico", () => {
    const filler = () => manyGames(99, { k: 1, d: 1, a: 1 })
    // Mismos totales (K+A = 2, D = 2) en las dos últimas partidas; solo X tiene una perfecta.
    const x = [...filler(), match({ at: "2026-11-30T20:00", win: true, k: 2, d: 0, a: 0 }), match({ at: "2026-11-30T21:00", win: false, k: 0, d: 2, a: 0 })]
    const y = [...filler(), match({ at: "2026-11-30T20:00", win: true, k: 1, d: 1, a: 0 }), match({ at: "2026-11-30T21:00", win: false, k: 1, d: 1, a: 0 })]
    const ps = players([{ alias: "SinPerfecta", matches: y }, { alias: "ConPerfecta", matches: x }])
    expect(ps[0].kda).toBe(ps[1].kda)
    expect(positions(rankKda(ps).standings)).toEqual(["ConPerfecta:1", "SinPerfecta:2"])
  })
})

describe("Mejor Racha (RF-69)", () => {
  it("ejemplo oficial: A, B, C, D", () => {
    const build = (best: number, second: number, bestK: number) => [
      ...sequence("W".repeat(best), "2026-11-23T00:30", { everyMin: 30, k: bestK / 10, d: 10, a: 0 }),
      match({ at: "2026-11-24T23:00", win: false }),
      ...sequence("W".repeat(second), "2026-11-25T00:30", { everyMin: 30 }),
    ]
    const ps = players([
      { alias: "D", matches: build(19, 18, 900) },
      { alias: "C", matches: build(20, 12, 720) },
      { alias: "B", matches: build(20, 15, 490) },
      { alias: "A", matches: build(20, 15, 580) },
    ])
    const a = ps.find((p) => p.alias === "A")!
    expect(a.best?.kda).toBeCloseTo(5.8)
    expect(order(rankStreak(ps))).toEqual(["A", "B", "C", "D"])
  })

  it("empate total tras los tres criterios → posición compartida; racha activa", () => {
    const ps = players([
      { alias: "X", matches: sequence("WWLWW", "2026-11-23T10:00") },
      { alias: "Y", matches: sequence("WWLWW", "2026-11-24T10:00") },
    ])
    expect(positions(rankStreak(ps))).toEqual(["X:1", "Y:1"])
    expect(ps[0].currentStreak).toBe(2)
    expect(ps[0].best?.active).toBe(false) // igual longitud y KDA: se toma la más antigua como "mejor"
    expect(ps[0].second?.active).toBe(true)
  })
})

describe("El Constante (RF-72)", () => {
  it("clasifica por días con ≥ 3 partidas; empate en el primer lugar → candidatos al sorteo", () => {
    const ps = players([
      { alias: "Dos", matches: [...sequence("WWW", "2026-11-23T10:00"), ...sequence("LLL", "2026-11-24T10:00")] },
      { alias: "DosB", matches: [...sequence("WLW", "2026-11-25T10:00"), ...sequence("LLLLLLLL", "2026-11-26T10:00")] },
      { alias: "Uno", matches: [...sequence("WWWWWWWWWWWW", "2026-11-23T08:00", { everyMin: 30 })] },
      { alias: "Descalif", matches: [...sequence("WWW", "2026-11-23T10:00"), ...sequence("WWW", "2026-11-24T10:00"), ...sequence("WWW", "2026-11-25T10:00")], status: "disqualified" },
    ])
    const res = buildChallenges(ps.length ? [] : [], { cfg: TEST_EVENT, nowMs: AFTER_END })
    expect(res.constant).toEqual([])
    const built = buildChallenges(
      [
        ...toChallengeRows({ alias: "Dos", gameName: "dos" }, [...sequence("WWW", "2026-11-23T10:00"), ...sequence("LLL", "2026-11-24T10:00")]),
        ...toChallengeRows({ alias: "DosB", gameName: "dosb" }, [...sequence("WLW", "2026-11-25T10:00"), ...sequence("LLLL", "2026-11-26T10:00")]),
        ...toChallengeRows({ alias: "Uno", gameName: "uno" }, sequence("WWWWWWWWWWWW", "2026-11-23T08:00", { everyMin: 30 })),
        ...toChallengeRows({ alias: "Descalif", gameName: "descalif", status: "disqualified" }, [...sequence("WWW", "2026-11-23T10:00"), ...sequence("WWW", "2026-11-24T10:00"), ...sequence("WWW", "2026-11-25T10:00")]),
      ],
      { cfg: TEST_EVENT, nowMs: AFTER_END },
    )
    expect(positions(built.constant)).toEqual(["Dos:1", "DosB:1", "Uno:3"])
    expect(constantTiedLeaders(built.constant).map((s) => s.alias)).toEqual(["Dos", "DosB"])
    expect(built.constantDays).toEqual({ elapsed: 8, remaining: 0, total: 8 })
    expect(ps.find((p) => p.alias === "Descalif")?.constantDays).toBe(3)
  })

  it("RF-122: entrega los registros administrativos; su validez se decide en prizeAllocation", () => {
    const rows = [
      ...toChallengeRows({ alias: "A", gameName: "a" }, sequence("WWW", "2026-11-23T10:00")),
      ...toChallengeRows({ alias: "B", gameName: "b" }, sequence("WWW", "2026-11-24T10:00")),
    ]
    const rec = (category: string, winnerKey: string) => ({ category, candidates: [], winnerKey, method: "m", verification: "v", drawnAt: "2026-12-02T00:00:00.000Z" })
    const built = buildChallenges(rows, { cfg: TEST_EVENT, nowMs: AFTER_END, records: [rec("constant", "b#tst"), rec("champion", "a#tst")] })
    expect(built.constantDraw?.winnerKey).toBe("b#tst")
    expect(built.resolutions).toEqual({ champion: expect.objectContaining({ winnerKey: "a#tst" }), runnerUp: null })
    // RF-C6-02: resolución de un empate persistente en el Top 2 (categoría runner_up).
    const withTop2 = buildChallenges(rows, { cfg: TEST_EVENT, nowMs: AFTER_END, records: [rec("runner_up", "b#tst"), rec("perseverance", "a#tst")] })
    expect(withTop2.resolutions).toEqual({ champion: null, runnerUp: expect.objectContaining({ winnerKey: "b#tst" }) })
  })
})

describe("respuesta completa", () => {
  it("expone las clasificaciones estadísticas y el mínimo oficial de KDA (100)", () => {
    const res = buildChallenges(toChallengeRows({ alias: "A", gameName: "a" }, sequence("WWL", "2026-11-24T10:00")), { cfg: TEST_EVENT, nowMs: DURING })
    expect(res.kdaMinGames).toBe(100)
    // RF-C6-03: con 3 partidas ya compite en Especialista (sin mínimo de 50).
    expect(res.specialist).toHaveLength(1)
    expect(res).not.toHaveProperty("specialistPending")
    expect(res).not.toHaveProperty("specialistMinGames")
    expect(res.players[0]).not.toHaveProperty("gamesLastWeek")
    expect(res.streak).toHaveLength(1)
    expect(res.kda).toHaveLength(0)
    expect(res.kdaPending[0]).toMatchObject({ alias: "A", remaining: 97 })
    expect(res.constant).toHaveLength(1)
    expect(res.constantDraw).toBeNull()
  })
})
