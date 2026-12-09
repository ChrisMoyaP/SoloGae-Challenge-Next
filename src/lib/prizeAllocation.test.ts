import { describe, it, expect } from "vitest"
import { allocatePrizes, compareChampion, computeFinalAmounts, splitEvenly, type AllocationInput, type RankingEntry } from "./prizeAllocation"
import { computePrizeDistribution } from "@/utils/prizePool"
import { chileTs, TEST_EVENT } from "../../tests/fixtures/scenario"
import type { ChallengeStanding, PlayerChallengeStats, PrizeDrawRecord } from "@/types/Challenges"

/**
 * RF-117…RF-122 — Asignación central de premios. Escenarios con datos ficticios construidos
 * directamente (clasificaciones ya calculadas): se prueba la asignación, no las métricas.
 */
const DURING = chileTs("2026-11-29T12:00")
const AFTER = chileTs("2026-12-02T12:00")
const BEFORE = chileTs("2026-11-20T12:00")

function player(key: string, over: Partial<PlayerChallengeStats> = {}): PlayerChallengeStats {
  return {
    key, alias: key.toUpperCase(), gameName: key, tagLine: "T", region: "LA2", competitionStatus: "active", prizeEligible: true,
    retiredMarker: false, games: 120, wins: 60, losses: 60, kills: 0, deaths: 0, assists: 0, kda: 2, perfectGames: 0,
    perfectRate: 0, bestStreak: 3, secondStreak: 2, currentStreak: 0, best: null, second: null, specialist: null,
    specialistPending: null, constantDays: 5, gamesLastWeek: 10, ...over,
  }
}

function rank(key: string, tier: string, division: string, lp: number, over: Partial<RankingEntry> = {}): RankingEntry {
  return { key, alias: key.toUpperCase(), tier, rank: division, lp, eligible: true, games: 120, wins: 60, ...over }
}

/** Clasificación a partir de [clave, posición, valor]. */
function board(...entries: [string, number, number][]): ChallengeStanding[] {
  return entries.map(([key, position, value]) => ({
    key, alias: key.toUpperCase(), gameName: key, tagLine: "T", region: "LA2", games: 120, value, position, gapToLeader: 0,
    tied: entries.filter((e) => e[1] === position).length > 1,
  }))
}

function input(over: Partial<{
  ranking: RankingEntry[]; players: PlayerChallengeStats[]; specialist: ChallengeStanding[]; streak: ChallengeStanding[]
  kda: ChallengeStanding[]; constant: ChallengeStanding[]; constantDraw: PrizeDrawRecord | null
  resolutions: { champion: PrizeDrawRecord | null; perseverance: PrizeDrawRecord | null }; nowMs: number
}>): AllocationInput {
  const ranking = over.ranking ?? []
  return {
    ranking,
    challenges: {
      players: over.players ?? ranking.map((r) => player(r.key)),
      specialist: over.specialist ?? [],
      streak: over.streak ?? [],
      kda: over.kda ?? [],
      constant: over.constant ?? [],
      constantDraw: over.constantDraw ?? null,
      resolutions: over.resolutions ?? { champion: null, perseverance: null },
    },
    cfg: TEST_EVENT,
    nowMs: over.nowMs ?? AFTER,
  }
}

const record = (category: string, winnerKey: string, candidates: string[] = []): PrizeDrawRecord => ({
  category, winnerKey, candidates: candidates.map((k) => ({ key: k, alias: k })), method: "m", verification: "v", drawnAt: "2026-12-02T00:00:00.000Z",
})

const keys = (ws: { key: string }[]) => ws.map((w) => w.key)

// Ranking base: A > B > C > D > E > F (todos elegibles).
const BASE = [
  rank("a", "DIAMOND", "I", 80), rank("b", "DIAMOND", "II", 50), rank("c", "EMERALD", "I", 10),
  rank("d", "GOLD", "I", 10), rank("e", "SILVER", "I", 10), rank("f", "BRONZE", "I", 10),
]

describe("RF-118 — orden de asignación y exclusiones", () => {
  it("el campeón general, líder también en Racha, OTP y KDA, cede esos premios al siguiente elegible (sus estadísticas se conservan)", () => {
    const alloc = allocatePrizes(input({
      ranking: BASE,
      streak: board(["a", 1, 12], ["b", 2, 9]),
      specialist: board(["a", 1, 80], ["c", 2, 60]),
      kda: board(["a", 1, 5], ["d", 2, 4]),
      constant: board(["e", 1, 8]),
    }))
    expect(keys(alloc.categories.champion.winners)).toEqual(["a"])
    expect(keys(alloc.categories.streak.winners)).toEqual(["b"])
    expect(keys(alloc.categories.specialist.winners)).toEqual(["c"])
    expect(keys(alloc.categories.kda.winners)).toEqual(["d"])
    // Líder estadístico ≠ ganador; queda marcado el motivo de exclusión.
    expect(alloc.categories.kda.leaderKey).toBe("a")
    expect(alloc.categories.kda.excluded.get("a")).toBe("champion")
  })

  it("un mismo participante puede ganar los tres premios individuales; luego queda fuera de El Constante y Perseverancia", () => {
    const alloc = allocatePrizes(input({
      ranking: BASE,
      streak: board(["b", 1, 9], ["c", 2, 5]),
      specialist: board(["b", 1, 70], ["c", 2, 60]),
      kda: board(["b", 1, 4], ["c", 2, 3]),
      constant: board(["b", 1, 20], ["d", 2, 18]),
    }))
    for (const id of ["streak", "specialist", "kda"] as const) expect(keys(alloc.categories[id].winners)).toEqual(["b"])
    expect(alloc.wonBy.get("b")).toEqual(["streak", "specialist", "kda"])
    expect(keys(alloc.categories.constant.winners)).toEqual(["d"])
    expect(alloc.categories.constant.excluded.get("b")).toBe("streak")
    expect(alloc.perseverance.rows.find((r) => r.key === "b")?.excludedBy).toBe("streak")
  })

  it("premio individual compartido: todos los empatados son ganadores y quedan excluidos de El Constante", () => {
    const alloc = allocatePrizes(input({
      ranking: BASE,
      kda: board(["c", 1, 4], ["d", 1, 4], ["e", 3, 3]),
      constant: board(["c", 1, 20], ["d", 2, 19], ["e", 3, 15]),
    }))
    expect(alloc.categories.kda.shared).toBe(true)
    expect(keys(alloc.categories.kda.winners)).toEqual(["c", "d"])
    expect(keys(alloc.categories.constant.winners)).toEqual(["e"])
  })

  it("el ganador de El Constante queda excluido de Perseverancia", () => {
    // Elegibles a Perseverancia: A…F; sin exclusiones, el penúltimo sería E.
    const alloc = allocatePrizes(input({ ranking: BASE, constant: board(["e", 1, 20], ["f", 2, 10]) }))
    expect(keys(alloc.categories.constant.winners)).toEqual(["e"])
    // Sin E: …C, D, F → penúltimo D.
    expect(keys(alloc.categories.perseverance.winners)).toEqual(["d"])
    expect(alloc.categories.perseverance.excluded.get("e")).toBe("constant")
  })

  it("descalificados, retirados y sin derecho a premios nunca ganan, aunque lideren", () => {
    const ranking = [rank("x", "MASTER", "I", 300, { eligible: false }), ...BASE]
    const alloc = allocatePrizes(input({ ranking }))
    expect(alloc.categories.champion.leaderKey).toBe("x")
    expect(keys(alloc.categories.champion.winners)).toEqual(["a"])
  })

  it("antes del inicio no hay ganadores; durante el torneo todo es provisional", () => {
    expect(allocatePrizes(input({ ranking: BASE, nowMs: BEFORE })).categories.champion.outcome).toBe("not_started")
    const during = allocatePrizes(input({ ranking: BASE, kda: board(["c", 1, 4]), nowMs: DURING }))
    expect(during.categories.champion.outcome).toBe("provisional")
    expect(during.categories.kda.outcome).toBe("provisional")
    expect(during.categories.streak.outcome).toBe("provisional") // sin candidatos aún: no es "sin ganador"
  })
})

describe("RF-120 — desempates del Campeón general", () => {
  it("rango → división → LP → win rate exacto → victorias; nunca alfabético", () => {
    const tie = (over: Partial<RankingEntry>) => rank("z", "DIAMOND", "I", 80, over)
    expect(compareChampion(rank("a", "MASTER", "I", 0), rank("b", "DIAMOND", "I", 99))).toBeLessThan(0)
    expect(compareChampion(rank("a", "DIAMOND", "I", 0), rank("b", "DIAMOND", "II", 99))).toBeLessThan(0)
    // Win rate exacto: 61/100 (61 %) vs 122/201 (60,69 %): misma cifra redondeada a 1 decimal no importa.
    expect(compareChampion(tie({ games: 100, wins: 61 }), tie({ games: 201, wins: 122 }))).toBeLessThan(0)
    // Mismo win rate (50 %): más victorias.
    expect(compareChampion(tie({ games: 100, wins: 50 }), tie({ games: 120, wins: 60 }))).toBeGreaterThan(0)
    expect(compareChampion(tie({}), tie({}))).toBe(0)
  })

  it("empate por rango y LP resuelto por win rate", () => {
    const ranking = [rank("a", "DIAMOND", "I", 80, { games: 100, wins: 55 }), rank("b", "DIAMOND", "I", 80, { games: 100, wins: 60 }), ...BASE.slice(2)]
    expect(keys(allocatePrizes(input({ ranking })).categories.champion.winners)).toEqual(["b"])
  })

  it("empate exacto: pendiente de resolución; bloquea etapas posteriores que dependan de él", () => {
    const ranking = [rank("a", "DIAMOND", "I", 80), rank("b", "DIAMOND", "I", 80), ...BASE.slice(2)]
    const alloc = allocatePrizes(input({
      ranking,
      kda: board(["a", 1, 5], ["c", 2, 4]), // si gana A, KDA → C; si gana B, KDA → A: depende
      streak: board(["d", 1, 7]), // no depende de quién sea campeón
    }))
    expect(alloc.categories.champion.outcome).toBe("pending_resolution")
    expect(alloc.categories.champion.tiedKeys.sort()).toEqual(["a", "b"])
    expect(alloc.categories.champion.winners).toEqual([])
    expect(alloc.categories.kda.outcome).toBe("blocked")
    expect(alloc.categories.kda.blockedBy).toBe("champion")
    expect(alloc.categories.streak.outcome).toBe("final")
    expect(keys(alloc.categories.streak.winners)).toEqual(["d"])
  })

  it("la resolución administrativa registrada fija al campeón y desbloquea lo demás", () => {
    const ranking = [rank("a", "DIAMOND", "I", 80), rank("b", "DIAMOND", "I", 80), ...BASE.slice(2)]
    const alloc = allocatePrizes(input({
      ranking, kda: board(["a", 1, 5], ["c", 2, 4]),
      resolutions: { champion: record("champion", "b", ["a", "b"]), perseverance: null },
    }))
    expect(keys(alloc.categories.champion.winners)).toEqual(["b"])
    expect(alloc.categories.champion.resolvedByRecord).toBe(true)
    expect(keys(alloc.categories.kda.winners)).toEqual(["a"])
  })
})

describe("RF-122 — El Constante y Perseverancia", () => {
  it("varios líderes tras las exclusiones: sorteo pendiente sobre los candidatos definitivos", () => {
    // B lidera El Constante pero ganó Mejor Racha: los candidatos definitivos son C y D.
    const alloc = allocatePrizes(input({
      ranking: BASE, streak: board(["b", 1, 9]), constant: board(["b", 1, 30], ["c", 2, 28], ["d", 2, 28]),
    }))
    expect(alloc.categories.constant.outcome).toBe("pending_resolution")
    expect(alloc.categories.constant.tiedKeys.sort()).toEqual(["c", "d"])
  })

  it("un sorteo hecho sobre la clasificación anterior a las exclusiones no se acepta", () => {
    const base = { ranking: BASE, constant: board(["b", 1, 30], ["c", 1, 30], ["d", 1, 30]), streak: board(["b", 1, 9]) }
    const stale = allocatePrizes(input({ ...base, constantDraw: record("constant", "c", ["b", "c", "d"]) }))
    expect(stale.categories.constant.recordMismatch).toBe(true)
    expect(stale.categories.constant.outcome).toBe("pending_resolution")
    const ok = allocatePrizes(input({ ...base, constantDraw: record("constant", "c", ["c", "d"]) }))
    expect(keys(ok.categories.constant.winners)).toEqual(["c"])
    expect(ok.categories.constant.resolvedByRecord).toBe(true)
  })

  it("Perseverancia: un empate en el ranking se resuelve por partidas de la última semana y luego totales", () => {
    const ranking = [...BASE.slice(0, 4), rank("e", "SILVER", "I", 10), rank("e2", "SILVER", "I", 10), rank("f", "BRONZE", "I", 10)]
    const players = ranking.map((r) => player(r.key))
    const set = (k: string, over: Partial<PlayerChallengeStats>) => Object.assign(players.find((p) => p.key === k)!, over)
    // E y E2 empatan en rango y LP (posición 5): el de menos partidas en la última semana queda más abajo.
    set("e", { gamesLastWeek: 12 })
    set("e2", { gamesLastWeek: 8 })
    let alloc = allocatePrizes(input({ ranking, players }))
    // Orden de Perseverancia: …D, E, E2, F → penúltimo E2.
    expect(keys(alloc.categories.perseverance.winners)).toEqual(["e2"])
    // Misma última semana: decide el total de partidas.
    set("e2", { gamesLastWeek: 12, games: 130 })
    alloc = allocatePrizes(input({ ranking, players }))
    expect(keys(alloc.categories.perseverance.winners)).toEqual(["e"])
    // Persiste el empate: pendiente de resolución administrativa (no "sin ganador").
    set("e2", { gamesLastWeek: 12, games: 120 })
    alloc = allocatePrizes(input({ ranking, players }))
    expect(alloc.categories.perseverance.outcome).toBe("pending_resolution")
    expect(alloc.categories.perseverance.tiedKeys.sort()).toEqual(["e", "e2"])
    // Resolución registrada.
    alloc = allocatePrizes(input({ ranking, players, resolutions: { champion: null, perseverance: record("perseverance", "e2", ["e", "e2"]) } }))
    expect(keys(alloc.categories.perseverance.winners)).toEqual(["e2"])
  })

  it("con menos de dos elegibles al cierre no hay ganador", () => {
    const players = BASE.map((r) => player(r.key, { games: r.key === "a" || r.key === "b" ? 120 : 50 }))
    const alloc = allocatePrizes(input({ ranking: BASE, players }))
    // A es campeón (excluido); solo B cumple 101 partidas → menos de dos elegibles.
    expect(alloc.categories.perseverance.outcome).toBe("no_winner")
  })

  it("un empate pendiente de El Constante bloquea Perseverancia solo si puede cambiarla", () => {
    // C y F empatan en El Constante. Si gana F, el penúltimo cambia (F es el último del ranking).
    const affected = allocatePrizes(input({ ranking: BASE, constant: board(["c", 1, 20], ["f", 1, 20]) }))
    expect(affected.categories.perseverance.outcome).toBe("blocked")
    expect(affected.categories.perseverance.blockedBy).toBe("constant")
    // A y B empatados arriba: con cualquiera de los dos excluido, el penúltimo sigue siendo E.
    const stable = allocatePrizes(input({ ranking: BASE, constant: board(["b", 1, 20], ["c", 1, 20]) }))
    expect(keys(stable.categories.perseverance.winners)).toEqual(["e"])
  })
})

describe("RF-119 / RF-121 — montos, redistribución y premios compartidos", () => {
  const dist20 = computePrizeDistribution({ participants: 20, entryFee: 15_000 })
  // Ranking amplio: tras las exclusiones quedan F, G y H para Perseverancia (penúltimo: G).
  const BIG = [...BASE, rank("g", "IRON", "I", 10), rank("h", "IRON", "II", 10)]
  const full = () => input({
    ranking: BIG,
    streak: board(["b", 1, 9]), specialist: board(["c", 1, 60]), kda: board(["d", 1, 4]),
    constant: board(["e", 1, 20]),
  })

  it("ejemplo obligatorio con 20 pagos: distribución normal", () => {
    const amounts = computeFinalAmounts(dist20, allocatePrizes(full()))
    const finals = Object.fromEntries(Object.values(amounts.categories).map((c) => [c.id, c.final]))
    expect(finals).toEqual({ champion: 150_000, streak: 40_000, specialist: 40_000, kda: 40_000, perseverance: 15_000, constant: 15_000 })
    expect(amounts.redistribution).toBe("none")
  })

  it("ejemplo obligatorio: Perseverancia sin ganador → +$5.000 a Racha, OTP y KDA", () => {
    const i = full()
    // Solo A y B cumplen 101 partidas: A es campeón y B ganó Racha → nadie elegible en Perseverancia.
    i.challenges.players = BIG.map((r) => player(r.key, { games: r.key === "a" || r.key === "b" ? 120 : 80 }))
    const alloc = allocatePrizes(i)
    expect(alloc.categories.perseverance.outcome).toBe("no_winner")
    const amounts = computeFinalAmounts(dist20, alloc)
    const finals = Object.fromEntries(Object.values(amounts.categories).map((c) => [c.id, c.final]))
    expect(finals).toEqual({ champion: 150_000, streak: 45_000, specialist: 45_000, kda: 45_000, perseverance: 0, constant: 15_000 })
    expect(amounts.categories.kda.redistributed).toBe(5_000)
    expect(Object.values(finals).reduce((s, x) => s + x, 0)).toBe(300_000)
  })

  it("varias categorías sin ganador: se reparten entre las individuales que sí tienen", () => {
    const i = full()
    i.challenges.kda = []
    i.challenges.constant = []
    i.challenges.players = BIG.map((r) => player(r.key, { games: 80 }))
    const amounts = computeFinalAmounts(dist20, allocatePrizes(i))
    // Libres: KDA 40.000 + Constante 15.000 + Perseverancia 15.000 = 70.000 → 35.000 a Racha y OTP.
    expect(amounts.categories.streak.final).toBe(75_000)
    expect(amounts.categories.specialist.final).toBe(75_000)
    expect(amounts.categories.kda.final).toBe(0)
    expect(Object.values(amounts.categories).reduce((s, c) => s + c.final, 0)).toBe(300_000)
  })

  it("ninguna categoría individual con ganador: el monto libre se suma al Campeón general", () => {
    const i = input({ ranking: BASE, players: BIG.map((r) => player(r.key, { games: 80 })) })
    const amounts = computeFinalAmounts(dist20, allocatePrizes(i))
    expect(amounts.categories.champion.final).toBe(300_000)
    expect(amounts.categories.champion.redistributed).toBe(150_000)
  })

  it("sin ningún ganador (ni campeón): el pozo queda pendiente de resolución administrativa", () => {
    const i = input({ ranking: BASE.map((r) => ({ ...r, eligible: false })), players: [] })
    const amounts = computeFinalAmounts(dist20, allocatePrizes(i))
    expect(amounts.redistribution).toBe("pool_pending")
    expect(Object.values(amounts.categories).every((c) => c.final === 0 && c.shares.length === 0)).toBe(true)
  })

  it("no redistribuye durante el torneo ni con resoluciones pendientes", () => {
    const during = computeFinalAmounts(dist20, allocatePrizes({ ...input({ ranking: BASE }), nowMs: DURING }))
    expect(during.redistribution).toBe("none")
    expect(during.categories.kda.final).toBe(40_000)
    const i = input({ ranking: BASE, constant: board(["c", 1, 20], ["d", 1, 20]), players: BIG.map((r) => player(r.key, { games: 80 })) })
    const pending = computeFinalAmounts(dist20, allocatePrizes(i))
    expect(pending.redistribution).toBe("pending")
    expect(pending.categories.kda.final).toBe(40_000)
  })

  it("premio compartido: se divide el monto FINAL (tras redistribuir), en pesos enteros y sin perder pesos", () => {
    const i = full()
    i.challenges.kda = board(["c", 1, 4], ["d", 1, 4], ["e", 1, 4])
    i.challenges.players = BIG.map((r) => player(r.key, { games: r.key === "a" || r.key === "b" ? 120 : 80 }))
    const amounts = computeFinalAmounts(computePrizeDistribution({ participants: 21, entryFee: 15_000 }), allocatePrizes(i))
    const kda = amounts.categories.kda
    expect(kda.shares).toHaveLength(3)
    expect(kda.shares.reduce((s, x) => s + x.amount, 0)).toBe(kda.final)
    expect(Math.max(...kda.shares.map((s) => s.amount)) - Math.min(...kda.shares.map((s) => s.amount))).toBeLessThanOrEqual(1)
    expect(Object.values(amounts.categories).reduce((s, c) => s + c.final, 0)).toBe(315_000)
  })

  it("splitEvenly: enteros, deterministas y con suma exacta", () => {
    expect(splitEvenly(10, 3)).toEqual([4, 3, 3])
    expect(splitEvenly(15_000, 3)).toEqual([5_000, 5_000, 5_000])
    expect(splitEvenly(7, 0)).toEqual([])
  })

  it("pozo insuficiente: sin montos", () => {
    const amounts = computeFinalAmounts(computePrizeDistribution({ participants: 1, entryFee: 15_000 }), allocatePrizes(full()))
    expect(amounts.valid).toBe(false)
  })
})
