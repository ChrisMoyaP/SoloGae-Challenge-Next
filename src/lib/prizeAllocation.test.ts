import { describe, it, expect } from "vitest"
import { allocatePrizes, compareChampion, computeFinalAmounts, splitEvenly, type AllocationInput, type RankingEntry } from "./prizeAllocation"
import { computePrizeDistribution } from "@/utils/prizePool"
import { chileTs, TEST_EVENT } from "../../tests/fixtures/scenario"
import type { ChallengeStanding, PlayerChallengeStats, PrizeDrawRecord } from "@/types/Challenges"

/**
 * RF-117…RF-122 y ciclo 6 (RF-C6-02/05/06/07) — Asignación central de premios. Escenarios con datos ficticios construidos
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
    constantDays: 5, ...over,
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
  resolutions: { champion: PrizeDrawRecord | null; runnerUp: PrizeDrawRecord | null }; nowMs: number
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
      resolutions: over.resolutions ?? { champion: null, runnerUp: null },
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

describe("RF-118 / RF-C6-06 — acumulación y exclusiones", () => {
  it("Top 1 liderando varias categorías: solo recibe Campeón general; Racha, OTP y KDA pasan al siguiente elegible", () => {
    const alloc = allocatePrizes(input({
      ranking: BASE,
      streak: board(["a", 1, 12], ["c", 2, 9]),
      specialist: board(["a", 1, 80], ["c", 2, 60]),
      kda: board(["a", 1, 5], ["d", 2, 4]),
      constant: board(["a", 1, 30], ["e", 2, 8]),
    }))
    expect(keys(alloc.categories.champion.winners)).toEqual(["a"])
    expect(keys(alloc.categories.streak.winners)).toEqual(["c"])
    expect(keys(alloc.categories.specialist.winners)).toEqual(["c"])
    expect(keys(alloc.categories.kda.winners)).toEqual(["d"])
    expect(keys(alloc.categories.constant.winners)).toEqual(["e"])
    expect(alloc.wonBy.get("a")).toEqual(["champion"])
    // Líder estadístico ≠ ganador; queda marcado el motivo de exclusión.
    expect(alloc.categories.kda.leaderKey).toBe("a")
    expect(alloc.categories.kda.excluded.get("a")).toBe("champion")
  })

  it("Top 2 liderando varias categorías: gana Top 2, Racha, OTP y KDA, pero no El Constante", () => {
    const alloc = allocatePrizes(input({
      ranking: BASE,
      streak: board(["b", 1, 9], ["c", 2, 5]),
      specialist: board(["b", 1, 70], ["c", 2, 60]),
      kda: board(["b", 1, 4], ["c", 2, 3]),
      constant: board(["b", 1, 20], ["d", 2, 18]),
    }))
    expect(keys(alloc.categories.runner_up.winners)).toEqual(["b"])
    for (const id of ["streak", "specialist", "kda"] as const) expect(keys(alloc.categories[id].winners)).toEqual(["b"])
    expect(alloc.wonBy.get("b")).toEqual(["runner_up", "streak", "specialist", "kda"])
    expect(keys(alloc.categories.constant.winners)).toEqual(["d"])
    expect(alloc.categories.constant.excluded.get("b")).toBe("runner_up")
  })

  // D7 (ciclo 6) reemplaza "luego queda fuera de El Constante": los ganadores individuales también optan a El Constante.
  it("un mismo participante puede ganar los tres premios individuales y además El Constante", () => {
    const alloc = allocatePrizes(input({
      ranking: BASE,
      streak: board(["c", 1, 9], ["d", 2, 5]),
      specialist: board(["c", 1, 70], ["d", 2, 60]),
      kda: board(["c", 1, 4], ["d", 2, 3]),
      constant: board(["c", 1, 20], ["d", 2, 18]),
    }))
    for (const id of ["streak", "specialist", "kda"] as const) expect(keys(alloc.categories[id].winners)).toEqual(["c"])
    expect(keys(alloc.categories.constant.winners)).toEqual(["c"])
    expect(alloc.wonBy.get("c")).toEqual(["constant", "streak", "specialist", "kda"])
    expect(alloc.categories.constant.excluded.has("c")).toBe(false)
  })

  it("premio individual compartido: todos los empatados son ganadores y siguen optando a El Constante", () => {
    const alloc = allocatePrizes(input({
      ranking: BASE,
      kda: board(["c", 1, 4], ["d", 1, 4], ["e", 3, 3]),
      constant: board(["c", 1, 20], ["d", 2, 19], ["e", 3, 15]),
    }))
    expect(alloc.categories.kda.shared).toBe(true)
    expect(keys(alloc.categories.kda.winners)).toEqual(["c", "d"])
    expect(keys(alloc.categories.constant.winners)).toEqual(["c"])
  })

  it("El Constante: el Top 2 que gana Racha sigue excluido; el ganador de Racha que no es Top 2 puede ganarlo", () => {
    const alloc = allocatePrizes(input({
      ranking: BASE,
      streak: board(["b", 1, 12], ["c", 2, 9]),
      constant: board(["b", 1, 30], ["d", 2, 20], ["c", 3, 10]),
    }))
    expect(keys(alloc.categories.streak.winners)).toEqual(["b"])
    expect(keys(alloc.categories.constant.winners)).toEqual(["d"])
    expect(alloc.categories.constant.excluded.get("b")).toBe("runner_up")
  })

  it("El Constante tiene un único ganador y excluye al Top 1 y al Top 2", () => {
    const alloc = allocatePrizes(input({ ranking: BASE, constant: board(["a", 1, 30], ["b", 2, 25], ["e", 3, 20], ["f", 4, 10]) }))
    expect(keys(alloc.categories.constant.winners)).toEqual(["e"])
    expect(alloc.categories.constant.excluded.get("a")).toBe("champion")
    expect(alloc.categories.constant.excluded.get("b")).toBe("runner_up")
  })

  it("descalificados, retirados y sin derecho a premios nunca ganan, aunque lideren (Top 1 y Top 2)", () => {
    const ranking = [rank("x", "MASTER", "I", 300, { eligible: false }), BASE[0], rank("y", "DIAMOND", "I", 70, { eligible: false }), ...BASE.slice(1)]
    const alloc = allocatePrizes(input({ ranking }))
    expect(alloc.categories.champion.leaderKey).toBe("x")
    expect(keys(alloc.categories.champion.winners)).toEqual(["a"])
    expect(keys(alloc.categories.runner_up.winners)).toEqual(["b"])
  })

  it("el resultado no depende del orden de entrada del ranking", () => {
    const forward = allocatePrizes(input({ ranking: BASE, streak: board(["b", 1, 9]), constant: board(["b", 1, 20], ["c", 2, 10]) }))
    const reversed = allocatePrizes(input({ ranking: [...BASE].reverse(), streak: board(["b", 1, 9]), constant: board(["b", 1, 20], ["c", 2, 10]) }))
    for (const id of ["champion", "runner_up", "constant", "streak", "specialist", "kda"] as const) {
      expect(keys(reversed.categories[id].winners)).toEqual(keys(forward.categories[id].winners))
    }
  })

  it("antes del inicio no hay ganadores; durante el torneo todo es provisional", () => {
    const before = allocatePrizes(input({ ranking: BASE, nowMs: BEFORE }))
    expect(before.categories.champion.outcome).toBe("not_started")
    expect(before.categories.runner_up.outcome).toBe("not_started")
    const during = allocatePrizes(input({ ranking: BASE, kda: board(["c", 1, 4]), nowMs: DURING }))
    expect(during.categories.champion.outcome).toBe("provisional")
    expect(during.categories.runner_up.outcome).toBe("provisional")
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
    // El Top 2 es el otro empatado: también depende de la resolución.
    expect(alloc.categories.runner_up.outcome).toBe("blocked")
    expect(alloc.categories.streak.outcome).toBe("final")
    expect(keys(alloc.categories.streak.winners)).toEqual(["d"])
  })

  it("la resolución administrativa registrada fija al campeón y desbloquea lo demás", () => {
    const ranking = [rank("a", "DIAMOND", "I", 80), rank("b", "DIAMOND", "I", 80), ...BASE.slice(2)]
    const alloc = allocatePrizes(input({
      ranking, kda: board(["a", 1, 5], ["c", 2, 4]),
      resolutions: { champion: record("champion", "b", ["a", "b"]), runnerUp: null },
    }))
    expect(keys(alloc.categories.champion.winners)).toEqual(["b"])
    expect(alloc.categories.champion.resolvedByRecord).toBe(true)
    expect(keys(alloc.categories.runner_up.winners)).toEqual(["a"])
    // A es Top 2 y puede ganar también Mejor KDA.
    expect(keys(alloc.categories.kda.winners)).toEqual(["a"])
  })
})

describe("RF-C6-02 — Top 2", () => {
  it("es el segundo elegible del ranking general, con los mismos desempates del campeón", () => {
    const ranking = [BASE[0], rank("b", "DIAMOND", "II", 50, { games: 100, wins: 50 }), rank("c", "DIAMOND", "II", 50, { games: 100, wins: 60 }), ...BASE.slice(3)]
    expect(keys(allocatePrizes(input({ ranking })).categories.runner_up.winners)).toEqual(["c"])
  })

  it("empate exacto en el segundo lugar: pendiente; bloquea El Constante solo si puede cambiarlo; la resolución lo fija", () => {
    const ranking = [BASE[0], rank("b", "DIAMOND", "II", 50), rank("c", "DIAMOND", "II", 50), ...BASE.slice(3)]
    const constant = board(["b", 1, 30], ["d", 2, 20])
    const tied = allocatePrizes(input({ ranking, constant }))
    expect(tied.categories.runner_up.outcome).toBe("pending_resolution")
    expect(tied.categories.runner_up.tiedKeys.sort()).toEqual(["b", "c"])
    expect(tied.categories.constant.outcome).toBe("blocked")
    expect(tied.categories.constant.blockedBy).toBe("runner_up")
    // Si El Constante no depende del Top 2, no se bloquea.
    const stable = allocatePrizes(input({ ranking, constant: board(["d", 1, 30], ["e", 2, 20]) }))
    expect(keys(stable.categories.constant.winners)).toEqual(["d"])
    const resolved = allocatePrizes(input({ ranking, constant, resolutions: { champion: null, runnerUp: record("runner_up", "c", ["b", "c"]) } }))
    expect(keys(resolved.categories.runner_up.winners)).toEqual(["c"])
    expect(resolved.categories.runner_up.resolvedByRecord).toBe(true)
    expect(keys(resolved.categories.constant.winners)).toEqual(["b"])
  })

  it("con un solo participante elegible al cierre no hay Top 2", () => {
    const alloc = allocatePrizes(input({ ranking: [BASE[0], ...BASE.slice(1).map((r) => ({ ...r, eligible: false }))] }))
    expect(keys(alloc.categories.champion.winners)).toEqual(["a"])
    expect(alloc.categories.runner_up.outcome).toBe("no_winner")
  })
})

describe("RF-122 — El Constante", () => {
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
})

describe("RF-119 / RF-121 / RF-C6-07 — montos, redistribución y premios compartidos", () => {
  const dist20 = computePrizeDistribution({ participants: 20, entryFee: 15_000 })
  const BIG = [...BASE, rank("g", "IRON", "I", 10), rank("h", "IRON", "II", 10)]
  const full = () => input({
    ranking: BIG,
    streak: board(["b", 1, 9]), specialist: board(["c", 1, 60]), kda: board(["d", 1, 4]),
    constant: board(["e", 1, 20]),
  })
  const finalsOf = (amounts: ReturnType<typeof computeFinalAmounts>) => Object.fromEntries(Object.values(amounts.categories).map((c) => [c.id, c.final]))

  it("ejemplo obligatorio con 20 pagos: 150.000 / 30.000 / 15.000 / 35.000 × 3", () => {
    const amounts = computeFinalAmounts(dist20, allocatePrizes(full()))
    expect(finalsOf(amounts)).toEqual({ champion: 150_000, runner_up: 30_000, constant: 15_000, streak: 35_000, specialist: 35_000, kda: 35_000 })
    expect(amounts.redistribution).toBe("none")
    // El Top 2 (B) también cobra Mejor Racha.
    expect(amounts.categories.runner_up.shares).toEqual([{ key: "b", alias: "B", amount: 30_000 }])
    expect(amounts.categories.streak.shares).toEqual([{ key: "b", alias: "B", amount: 35_000 }])
  })

  it("El Constante sin ganador → +$5.000 a Racha, OTP y KDA (regla de redistribución vigente)", () => {
    const i = full()
    i.challenges.constant = []
    const alloc = allocatePrizes(i)
    expect(alloc.categories.constant.outcome).toBe("no_winner")
    const amounts = computeFinalAmounts(dist20, alloc)
    const finals = finalsOf(amounts)
    expect(finals).toEqual({ champion: 150_000, runner_up: 30_000, constant: 0, streak: 40_000, specialist: 40_000, kda: 40_000 })
    expect(amounts.categories.kda.redistributed).toBe(5_000)
    expect(Object.values(finals).reduce((s, x) => s + x, 0)).toBe(300_000)
  })

  it("varias categorías sin ganador: se reparten entre las individuales que sí tienen", () => {
    const i = full()
    i.challenges.kda = []
    i.challenges.constant = []
    const amounts = computeFinalAmounts(dist20, allocatePrizes(i))
    // Libres: KDA 35.000 + Constante 15.000 = 50.000 → 25.000 a Racha y OTP.
    expect(amounts.categories.streak.final).toBe(60_000)
    expect(amounts.categories.specialist.final).toBe(60_000)
    expect(amounts.categories.kda.final).toBe(0)
    expect(Object.values(amounts.categories).reduce((s, c) => s + c.final, 0)).toBe(300_000)
  })

  // D8 (ciclo 6) reemplaza "el monto libre se suma al Campeón general": el campeón conserva su 50 %.
  it("ninguna categoría porcentual con ganador: el monto libre queda pendiente; el campeón conserva su 50 %", () => {
    const amounts = computeFinalAmounts(dist20, allocatePrizes(input({ ranking: BASE })))
    // Libres: Constante 15.000 + 3 × 35.000 = 120.000.
    expect(amounts.redistribution).toBe("unassigned")
    expect(amounts.categories.champion.final).toBe(150_000)
    expect(amounts.categories.champion.redistributed).toBe(0)
    expect(amounts.categories.runner_up.final).toBe(30_000)
    expect(amounts.categories.runner_up.status).toBe("assigned")
    for (const id of ["constant", "streak", "specialist", "kda"] as const) {
      expect(amounts.categories[id].final).toBe(0)
      expect(amounts.categories[id].status).toBe("pending_resolution")
    }
    expect(amounts.assigned).toBe(180_000)
    expect(amounts.pending).toBe(120_000)
  })

  it("sin ningún ganador (ni campeón): todo el pozo queda pendiente de resolución administrativa", () => {
    const i = input({ ranking: BASE.map((r) => ({ ...r, eligible: false })), players: [] })
    const amounts = computeFinalAmounts(dist20, allocatePrizes(i))
    expect(amounts.redistribution).toBe("unassigned")
    expect(Object.values(amounts.categories).every((c) => c.final === 0 && c.shares.length === 0)).toBe(true)
    expect(amounts.assigned).toBe(0)
    expect(amounts.pending).toBe(300_000)
  })

  it("asignado + pendiente = pozo: con resoluciones pendientes, sus montos quedan pendientes", () => {
    const amounts = computeFinalAmounts(dist20, allocatePrizes({ ...full(), challenges: { ...full().challenges, constant: board(["c", 1, 20], ["d", 1, 20]) } }))
    expect(amounts.categories.constant.status).toBe("pending_resolution")
    expect(amounts.pending).toBe(15_000)
    expect(amounts.assigned + amounts.pending).toBe(300_000)
  })

  it("durante el torneo los montos son provisionales: nada asignado ni pendiente", () => {
    const during = computeFinalAmounts(dist20, allocatePrizes({ ...full(), nowMs: DURING }))
    expect(Object.values(during.categories).every((c) => c.status === "provisional")).toBe(true)
    expect(during.assigned).toBe(0)
    expect(during.pending).toBe(0)
  })

  it("no redistribuye durante el torneo ni con resoluciones pendientes", () => {
    const during = computeFinalAmounts(dist20, allocatePrizes({ ...input({ ranking: BASE }), nowMs: DURING }))
    expect(during.redistribution).toBe("none")
    expect(during.categories.kda.final).toBe(35_000)
    const pending = computeFinalAmounts(dist20, allocatePrizes(input({ ranking: BASE, constant: board(["c", 1, 20], ["d", 1, 20]) })))
    expect(pending.redistribution).toBe("pending")
    expect(pending.categories.kda.final).toBe(35_000)
  })

  it("premio compartido: se divide el monto FINAL (tras redistribuir), en pesos enteros y sin perder pesos", () => {
    const i = full()
    i.challenges.kda = board(["c", 1, 4], ["d", 1, 4], ["e", 1, 4])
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

  // D3 (ciclo 6) reemplaza "sin montos": se asigna por prioridad, sin negativos y con suma exacta.
  it("pozo insuficiente (menos de 6 pagos): montos por prioridad, sin negativos y con suma exacta", () => {
    for (const n of [1, 5]) {
      const d = computePrizeDistribution({ participants: n, entryFee: 15_000 })
      const amounts = computeFinalAmounts(d, allocatePrizes(full()))
      expect(amounts.valid).toBe(true)
      expect(Object.values(amounts.categories).every((c) => c.final >= 0 && Number.isInteger(c.final))).toBe(true)
      expect(amounts.assigned + amounts.pending).toBe(d.total)
    }
    const five = computeFinalAmounts(computePrizeDistribution({ participants: 5, entryFee: 15_000 }), allocatePrizes(full()))
    expect(five.categories.champion.final).toBe(37_500)
    expect(five.categories.runner_up.final).toBe(30_000)
    expect(five.categories.constant.final).toBe(7_500)
    expect(five.categories.kda.final).toBe(0)
  })

  it("pozo insuficiente + El Constante sin ganador: su monto reducido se reparte entre las porcentuales con ganador", () => {
    const i = full()
    i.challenges.constant = []
    const amounts = computeFinalAmounts(computePrizeDistribution({ participants: 5, entryFee: 15_000 }), allocatePrizes(i))
    expect(amounts.redistribution).toBe("applied")
    expect(amounts.categories.constant.status).toBe("redistributed")
    expect([amounts.categories.streak.final, amounts.categories.specialist.final, amounts.categories.kda.final]).toEqual([2_500, 2_500, 2_500])
    expect(amounts.categories.champion.final).toBe(37_500)
  })
})
