import { describe, it, expect, beforeEach } from "vitest"
import {
  aggregatePlayerStats,
  bestSpecialistChampion,
  buildChallenges,
  computePerseverance,
  perseverancePhase,
  constantTiedLeaders,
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

describe("Especialista (RF-66 / RF-116)", () => {
  it("evalúa todos los campeones con ≥ 50 partidas y elige por victorias → WR → KDA (no el más jugado)", () => {
    const valid = validTournamentMatches([
      ...champGames(60, 40, "Ahri"), // 40 V, 66,7 %
      ...champGames(50, 40, "Zed"), // 40 V, 80 % → mejor
      ...champGames(49, 45, "Lux"), // más victorias, pero solo 49 partidas: no cumple
      ...champGames(120, 30, "Jinx"), // el más jugado, menos victorias
    ])
    expect(bestSpecialistChampion(valid)?.championName).toBe("Zed")
  })

  it("límites exactos: 49 partidas con el campeón no opta; 50 y 51 sí", () => {
    const ps = players([
      { alias: "P49", matches: champGames(49, 49, "Ahri") },
      { alias: "P50", matches: champGames(50, 20, "Zed") },
      { alias: "P51", matches: champGames(51, 21, "Lux") },
    ])
    expect(order(rankSpecialist(ps))).toEqual(["P51", "P50"])
    expect(ps.find((p) => p.alias === "P49")?.specialistPending).toMatchObject({ championName: "Ahri", games: 49, wins: 49, remaining: 1 })
    expect(ps.find((p) => p.alias === "P50")?.specialistPending).toBeNull()
  })

  it("más de 50 partidas en total pero menos de 50 con cada campeón: no opta", () => {
    const ps = players([{ alias: "Variado", matches: [...champGames(45, 30, "Ahri"), ...champGames(40, 30, "Zed"), ...champGames(30, 20, "Lux")] }])
    expect(ps[0].games).toBe(115)
    expect(ps[0].specialist).toBeNull()
    expect(ps[0].specialistPending).toMatchObject({ championName: "Ahri", remaining: 5 })
    expect(rankSpecialist(ps)).toHaveLength(0)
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
      { alias: "Pocas", matches: champGames(49, 45, "Ahri") },
      { alias: "SinPartidas", matches: [] },
    ])
    const standings = rankSpecialist(ps)
    expect(positions(standings)).toEqual([
      "MasVictorias:1", "MejorWR:2", "PeorWR:3", "MejorKDA:4", "PeorKDA:5", "EmpateTotalA:6", "EmpateTotalB:6",
    ])
    expect(standings.find((s) => s.alias === "MejorWR")?.gapToLeader).toBe(1)
    expect(standings.filter((s) => s.tied).map((s) => s.alias)).toEqual(["EmpateTotalA", "EmpateTotalB"])
  })

  it("partidas recuperadas retroactivamente cambian el resultado al recalcular (incluido cruzar el mínimo)", () => {
    const base = champGames(50, 30, "Ahri")
    const rival = champGames(50, 31, "Zed")
    expect(order(rankSpecialist(players([{ alias: "A", matches: base }, { alias: "B", matches: rival }])))).toEqual(["B", "A"])
    const recovered = champGames(2, 2, "Ahri", { fromDay: 7 })
    expect(order(rankSpecialist(players([{ alias: "A", matches: [...base, ...recovered] }, { alias: "B", matches: rival }])))).toEqual(["A", "B"])
    const almost = champGames(49, 49, "Ahri")
    expect(order(rankSpecialist(players([{ alias: "C", matches: almost }])))).toEqual([])
    expect(order(rankSpecialist(players([{ alias: "C", matches: [...almost, ...champGames(1, 0, "Ahri", { fromDay: 7 })] }])))).toEqual(["C"])
  })
})

describe("Mejor KDA (RF-67)", () => {
  it("requiere más de 100 partidas: 99 y 100 no optan, 101 sí; informa cuántas faltan", () => {
    const ps = players([
      { alias: "P99", matches: manyGames(99, { k: 20, d: 1, a: 20 }) },
      { alias: "P100", matches: manyGames(100, { k: 20, d: 1, a: 20 }) },
      { alias: "P101", matches: manyGames(101, { k: 3, d: 3, a: 3 }) },
      { alias: "P85", matches: manyGames(85) },
    ])
    const { standings, pending } = rankKda(ps)
    expect(order(standings)).toEqual(["P101"])
    expect(pending.map((p) => [p.alias, p.remaining])).toEqual([["P100", 1], ["P99", 2], ["P85", 16]])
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

describe("Perseverancia (RF-70)", () => {
  const eligibleGames = () => [...manyGames(96), ...sequence("WLWLW", "2026-11-29T10:00")] // 101, 5+ en la última semana

  it("ejemplo oficial: penúltimo entre elegibles (C)", () => {
    const ps = players([
      { alias: "A", matches: eligibleGames() }, { alias: "B", matches: eligibleGames() },
      { alias: "C", matches: eligibleGames() }, { alias: "D", matches: eligibleGames() },
      { alias: "E", matches: manyGames(42) }, { alias: "F", matches: manyGames(18) },
    ])
    const ranking = ["A", "B", "C", "D", "E", "F"].map((a, i) => ({ key: riotIdKey(a.toLowerCase(), "TST"), position: 10 + i }))
    const r = computePerseverance(ranking, ps, { cfg: TEST_EVENT, nowMs: AFTER_END })
    expect(r.state).toBe("final")
    expect(r.candidateKey).toBe(riotIdKey("c", "TST"))
    expect(r.rows.map((x) => x.eligiblePosition)).toEqual([1, 2, 3, 4, null, null])
  })

  it("excluye retirados, descalificados, 100 partidas y 4 en la última semana; 101 y 5 sí cumplen", () => {
    const lastWeek4 = [...manyGames(97, { fromDay: 0 }).map((m) => ({ ...m, ts: chileTs("2026-11-23T08:00") + Number(m.matchId.slice(-3)) * 60_000 })), ...sequence("WLWL", "2026-11-29T10:00")]
    const ps = players([
      { alias: "Uno", matches: eligibleGames() },
      { alias: "Retirado", matches: eligibleGames(), status: "withdrawn" },
      { alias: "Descalif", matches: eligibleGames(), status: "disqualified" },
      { alias: "Cien", matches: [...manyGames(95), ...sequence("WLWLW", "2026-11-29T10:00")] },
      { alias: "Cuatro", matches: lastWeek4 },
      { alias: "Dos", matches: eligibleGames() },
      { alias: "Tres", matches: eligibleGames() },
    ])
    const ranking = ps.map((p, i) => ({ key: p.key, position: i + 1 }))
    const r = computePerseverance(ranking, ps, { cfg: TEST_EVENT, nowMs: AFTER_END })
    const byAlias = Object.fromEntries(r.rows.map((x) => [x.alias, x]))
    expect(byAlias.Cien).toMatchObject({ games: 100, meetsGames: false, eligible: false })
    expect(byAlias.Cuatro).toMatchObject({ gamesLastWeek: 4, meetsLastWeek: false, eligible: false })
    expect(byAlias.Retirado.meetsStatus).toBe(false)
    expect(byAlias.Descalif.meetsStatus).toBe(false)
    expect(r.rows.filter((x) => x.eligible).map((x) => x.alias)).toEqual(["Uno", "Dos", "Tres"])
    expect(r.candidateKey).toBe(byAlias.Dos.key)
  })

  it("menos de dos elegibles → sin ganador; empate en el penúltimo → pendiente; en curso → provisional", () => {
    const ps = players([{ alias: "Solo", matches: eligibleGames() }, { alias: "Nadie", matches: manyGames(10) }])
    expect(computePerseverance(ps.map((p, i) => ({ key: p.key, position: i + 1 })), ps, { cfg: TEST_EVENT, nowMs: AFTER_END }).state).toBe("insufficient")
    expect(computePerseverance([], [], { cfg: TEST_EVENT, nowMs: AFTER_END }).state).toBe("insufficient")

    const three = players([{ alias: "A", matches: eligibleGames() }, { alias: "B", matches: eligibleGames() }, { alias: "C", matches: eligibleGames() }])
    const tied = computePerseverance(three.map((p, i) => ({ key: p.key, position: i === 2 ? 2 : i + 1 })), three, { cfg: TEST_EVENT, nowMs: AFTER_END })
    expect(tied.state).toBe("tie_pending")
    expect(tied.candidateKey).toBeNull()
    expect(tied.tiedKeys).toHaveLength(2)

    const during = players([{ alias: "A", matches: eligibleGames() }, { alias: "B", matches: eligibleGames() }], DURING)
    expect(computePerseverance(during.map((p, i) => ({ key: p.key, position: i + 1 })), during, { cfg: TEST_EVENT, nowMs: DURING }).state).toBe("provisional")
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
    expect(built.resolutions).toEqual({ champion: expect.objectContaining({ winnerKey: "a#tst" }), perseverance: null })
  })
})

describe("respuesta completa", () => {
  it("expone las seis clasificaciones y el mínimo oficial de KDA", () => {
    const res = buildChallenges(toChallengeRows({ alias: "A", gameName: "a" }, sequence("WWL", "2026-11-24T10:00")), { cfg: TEST_EVENT, nowMs: DURING })
    expect(res.kdaMinGames).toBe(101)
    // RF-116: con 3 partidas nadie llega a las 50 con un campeón.
    expect(res.specialistMinGames).toBe(50)
    expect(res.specialist).toHaveLength(0)
    expect(res.specialistPending[0]).toMatchObject({ alias: "A", games: 3, remaining: 47 })
    expect(res.streak).toHaveLength(1)
    expect(res.kda).toHaveLength(0)
    expect(res.kdaPending[0]).toMatchObject({ alias: "A", remaining: 98 })
    expect(res.constant).toHaveLength(1)
    expect(res.constantDraw).toBeNull()
  })
})

describe("Perseverancia por fase del torneo (RF-96)", () => {
  // TEST_EVENT: 23-nov → 1-dic (8 días); la última semana empieza el 24-nov 00:00 (hora de Chile).
  const BEFORE_LAST_WEEK = chileTs("2026-11-23T20:00")
  const IN_LAST_WEEK = chileTs("2026-11-29T12:00")
  const day1 = (pattern: string) => sequence(pattern, "2026-11-23T00:10", { everyMin: 10 })
  const games101 = "WL".repeat(50) + "W"

  it("antes de la última semana: la actividad final queda pendiente y no excluye a nadie", () => {
    const ps = players([
      { alias: "A", matches: day1(games101) }, { alias: "B", matches: day1(games101) },
      { alias: "C", matches: day1(games101) }, { alias: "Corto", matches: day1("WLW") },
    ], BEFORE_LAST_WEEK)
    const r = computePerseverance(ps.map((p, i) => ({ key: p.key, position: i + 1 })), ps, { cfg: TEST_EVENT, nowMs: BEFORE_LAST_WEEK })
    expect(r.phase).toBe("before_last_week")
    expect(r.state).toBe("provisional")
    expect(r.candidateKey).toBe(ps.find((p) => p.alias === "B")!.key)
    const byAlias = Object.fromEntries(r.rows.map((x) => [x.alias, x]))
    expect(byAlias.A).toMatchObject({ lastWeekState: "pending", gamesState: "met", eligible: true })
    // Menos de 101 partidas en curso: en progreso (aún puede cumplir), no incumplido.
    expect(byAlias.Corto).toMatchObject({ gamesState: "in_progress", gamesMissing: 98, eligible: false })
    expect(r.rows.some((x) => x.lastWeekState === "failed" || x.gamesState === "failed")).toBe(false)
  })

  it("antes de la última semana con menos de dos que cumplan lo evaluable: sin candidato, sin ganador definitivo", () => {
    const ps = players([{ alias: "A", matches: day1(games101) }, { alias: "B", matches: day1("WL") }], BEFORE_LAST_WEEK)
    const r = computePerseverance(ps.map((p, i) => ({ key: p.key, position: i + 1 })), ps, { cfg: TEST_EVENT, nowMs: BEFORE_LAST_WEEK })
    expect(r).toMatchObject({ phase: "before_last_week", state: "insufficient", candidateKey: null })
  })

  it("durante la última semana: cuenta partidas de la ventana, indica cuántas faltan y sigue siendo provisional", () => {
    const ps = players([
      { alias: "A", matches: [...day1(games101), ...sequence("WL", "2026-11-28T10:00")] },
      { alias: "B", matches: [...day1(games101), ...sequence("WLWLW", "2026-11-28T10:00")] },
    ], IN_LAST_WEEK)
    const r = computePerseverance(ps.map((p, i) => ({ key: p.key, position: i + 1 })), ps, { cfg: TEST_EVENT, nowMs: IN_LAST_WEEK })
    expect(r.phase).toBe("last_week")
    const a = r.rows.find((x) => x.alias === "A")!
    expect(a).toMatchObject({ lastWeekState: "in_progress", lastWeekMissing: 3, eligible: true })
    expect(r.rows.find((x) => x.alias === "B")!.lastWeekState).toBe("met")
    expect(r.state).toBe("provisional")
  })

  it("al cierre: evaluación definitiva (no cumplir la última semana excluye)", () => {
    const ps = players([
      { alias: "A", matches: [...day1(games101), ...sequence("WL", "2026-11-28T10:00")] },
      { alias: "B", matches: [...day1(games101), ...sequence("WLWLW", "2026-11-28T10:00")] },
      { alias: "C", matches: [...day1(games101), ...sequence("WLWLW", "2026-11-29T10:00")] },
    ])
    const r = computePerseverance(ps.map((p, i) => ({ key: p.key, position: i + 1 })), ps, { cfg: TEST_EVENT, nowMs: AFTER_END })
    expect(r.phase).toBe("closed")
    expect(r.rows.find((x) => x.alias === "A")).toMatchObject({ lastWeekState: "failed", eligible: false })
    expect(r).toMatchObject({ state: "final", candidateKey: ps.find((p) => p.alias === "B")!.key })
  })

  it("antes del inicio: sin candidato", () => {
    const r = computePerseverance([], [], { cfg: TEST_EVENT, nowMs: chileTs("2026-11-20T12:00") })
    expect(r).toMatchObject({ phase: "not_started", state: "insufficient", candidateKey: null })
  })

  it("perseverancePhase respeta los límites [inicio, fin)", () => {
    expect(perseverancePhase(TEST_EVENT, TEST_EVENT.start.getTime() - 1)).toBe("not_started")
    expect(perseverancePhase(TEST_EVENT, TEST_EVENT.start.getTime())).toBe("before_last_week")
    expect(perseverancePhase(TEST_EVENT, TEST_EVENT.end.getTime() - 7 * 86_400_000)).toBe("last_week")
    expect(perseverancePhase(TEST_EVENT, TEST_EVENT.end.getTime() - 1)).toBe("last_week")
    expect(perseverancePhase(TEST_EVENT, TEST_EVENT.end.getTime())).toBe("closed")
  })
})
