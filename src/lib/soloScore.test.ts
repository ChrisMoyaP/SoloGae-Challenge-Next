import { describe, expect, it } from "vitest"
import { SCORE_METRICS, SCORE_ROLES, SCORE_THRESHOLDS, SCORE_WEIGHTS, SOLO_SCORE_VERSION } from "@/constants/soloScore"
import { evaluateMatch, normalizeMetric, roundScore, scoreColor, type ScorePlayer } from "./soloScore"

const MIN30 = 1800
/** Jugador intermedio (≈ 5 puntos) de su rol, para una partida de 30 min. */
const player = (role: string, teamId: number, o: Partial<ScorePlayer> = {}): ScorePlayer => ({
  teamId, role, kills: 5, deaths: 5, assists: 7, cs: role === "UTILITY" ? 30 : 180, damageToChampions: 15000, visionScore: 24, ...o,
})
/** Diez jugadores: 0–4 equipo 100, 5–9 equipo 200, en orden Top, Jungla, Mid, ADC, Support. */
const match = (over: Record<number, Partial<ScorePlayer>> = {}) =>
  [100, 200].flatMap((team, t) => SCORE_ROLES.map((role, i) => player(role, team, over[t * 5 + i])))
const STAR: Partial<ScorePlayer> = { kills: 15, deaths: 1, assists: 10, cs: 280, damageToChampions: 40000, visionScore: 60 }
const POOR: Partial<ScorePlayer> = { kills: 0, deaths: 12, assists: 1, cs: 90, damageToChampions: 5000, visionScore: 5 }

describe("configuración", () => {
  it("pesos que suman 100 y umbrales crecientes en cada rol", () => {
    for (const role of SCORE_ROLES) {
      expect(SCORE_METRICS.reduce((s, m) => s + SCORE_WEIGHTS[role][m], 0)).toBe(100)
      for (const m of SCORE_METRICS) {
        const t = SCORE_THRESHOLDS[role][m]
        expect(t === null).toBe(SCORE_WEIGHTS[role][m] === 0)
        if (t) expect(t[0] < t[1] && t[1] < t[2]).toBe(true)
      }
    }
  })

  it("interpola linealmente y limita a 0–10", () => {
    expect([0, 0.5, 1.5, 2.5, 3.75, 5, 99].map((v) => normalizeMetric(v, [0.5, 2.5, 5]))).toEqual([0, 0, 2.5, 5, 7.5, 10, 10])
  })
})

describe("nota", () => {
  it("coincide con el cálculo manual (Mid)", () => {
    // KDA 5 → 10 · KP 10/20 = 50 % → 5 · 6,5 CS/min → 5 · 850/min → 7,5 · 0,7 visión/min → 5
    const players = match({ 0: { kills: 5 }, 1: { kills: 5 }, 2: { kills: 5, assists: 5, deaths: 2, cs: 195, damageToChampions: 25500, visionScore: 21 }, 3: { kills: 5 }, 4: { kills: 0 } })
    const r = evaluateMatch(players, MIN30, 200)[2]
    expect(r).toMatchObject({ status: "final", version: SOLO_SCORE_VERSION, role: "MIDDLE" })
    expect(r.metrics.map((m) => m.score)).toEqual([10, 5, 5, 7.5, 5])
    expect(r.score).toBeCloseTo(0.25 * 10 + 0.2 * 5 + 0.2 * 5 + 0.25 * 7.5 + 0.1 * 5, 10)
  })

  it("el resultado de la partida no cambia la nota: buena en derrota, mala en victoria", () => {
    const players = match({ 2: STAR, 7: POOR })
    const lost = evaluateMatch(players, MIN30, 100)
    const won = evaluateMatch(players, MIN30, 200)
    expect(lost[2].score).toBe(won[2].score)
    expect(lost[2].score!).toBeGreaterThan(7)
    expect(lost[7].score!).toBeLessThan(2) // equipo ganador
  })

  it("support con pocos CS: el farm no aplica y no altera la nota", () => {
    const [few, many, unknown] = [5, 250, null].map((cs) => evaluateMatch(match({ 4: { cs } }), MIN30, 200)[4])
    expect(few.score).toBe(many.score)
    expect(unknown).toMatchObject({ status: "final", score: few.score })
    expect(few.metrics.find((m) => m.metric === "farm")).toMatchObject({ score: null, weight: 0, appliedWeight: 0 })
  })

  it("KDA perfecto: sin muertes divide por 1; todo a cero sigue siendo finito", () => {
    const r = evaluateMatch(match({ 0: { kills: 4, deaths: 0, assists: 2 }, 1: { kills: 0, deaths: 0, assists: 0, cs: 0, damageToChampions: 0, visionScore: 0 } }), MIN30, 200)
    expect(r[0].metrics[0]).toMatchObject({ value: 6, score: 10 })
    expect(r[1]).toMatchObject({ status: "final", score: 0 })
  })

  it("remake y rol desconocido no se evalúan", () => {
    expect(evaluateMatch(match(), 200, 200)[0]).toMatchObject({ status: "remake", score: null, position: null })
    expect(evaluateMatch(match({ 0: { role: "" } }), MIN30, 200)[0]).toMatchObject({ status: "insufficient", role: null, score: null })
    expect(evaluateMatch(match(), null, 200)[0]).toMatchObject({ status: "insufficient", score: null })
  })

  it("datos incompletos: provisional desde 80 % con pesos reajustados; por debajo, sin evaluación; null ≠ 0", () => {
    const noVision = evaluateMatch(match({ 0: { visionScore: null } }), MIN30, 200)[0] // Top: 90 %
    expect(noVision.status).toBe("provisional")
    expect(noVision.metrics.reduce((s, m) => s + m.appliedWeight, 0)).toBeCloseTo(100)
    expect(noVision.score!).toBeGreaterThan(evaluateMatch(match({ 0: { visionScore: 0 } }), MIN30, 200)[0].score!)
    expect(evaluateMatch(match({ 0: { cs: null } }), MIN30, 200)[0].status).toBe("insufficient") // Top: 75 %
    expect(evaluateMatch(match({ 2: { cs: null } }), MIN30, 200)[2].status).toBe("provisional") // Mid: exactamente 80 %
  })

  it("equipo sin asesinatos: KP no disponible, no cero", () => {
    const zero = Object.fromEntries([0, 1, 2, 3, 4].map((i) => [i, { kills: 0, assists: 0 }]))
    const r = evaluateMatch(match(zero), MIN30, 100)
    expect(r[0]).toMatchObject({ status: "provisional" }) // Top: 85 %
    expect(r[0].metrics[1]).toMatchObject({ value: null, score: null })
    expect(r[4].status).toBe("insufficient") // Support: 65 %
    expect(r.every((x) => x.position === null && x.distinctions.length === 0)).toBe(true)
  })
})

describe("posición, MVP y ACE", () => {
  it("ordena a los diez y asigna MVP y ACE", () => {
    const r = evaluateMatch(match({ 2: STAR, 7: { ...STAR, deaths: 4, cs: 200 }, 5: POOR }), MIN30, 200)
    expect(r[2]).toMatchObject({ position: 1, tied: false, distinctions: ["MVP"] })
    expect(r[7]).toMatchObject({ position: 2, distinctions: ["ACE"] })
    expect(r[5].position).toBe(10)
    const byScore = [...r].sort((a, b) => b.score! - a.score!)
    expect(byScore.map((x) => x.position)).toEqual([...byScore.map((x) => x.position)].sort((a, b) => a! - b!))
  })

  it("si el MVP perdió, MVP es la distinción principal", () => {
    const r = evaluateMatch(match({ 2: STAR }), MIN30, 100)
    expect(r[2].distinctions).toEqual(["MVP", "ACE"])
    expect(r.filter((x) => x.distinctions.length > 0)).toHaveLength(1)
  })

  it("los empates reales comparten posición y distinción", () => {
    const r = evaluateMatch(match({ 2: STAR, 7: STAR }), MIN30, 200)
    expect([r[2], r[7]].map((x) => [x.position, x.tied])).toEqual([[1, true], [1, true]])
    expect(r[2].distinctions).toEqual(["MVP"])
    expect(r[7].distinctions).toEqual(["MVP", "ACE"])
    expect(r.some((x) => x.position === 2)).toBe(false)
  })

  it("si falta un dato de un jugador, nadie recibe posición ni distinción, pero sí nota", () => {
    const r = evaluateMatch(match({ 9: { damageToChampions: null } }), MIN30, 200)
    expect(r[0].status).toBe("final")
    expect(r.every((x) => x.position === null && x.distinctions.length === 0)).toBe(true)
    expect(evaluateMatch(match().slice(0, 9), MIN30, 200).every((x) => x.position === null)).toBe(true)
  })
})

it("el color sigue a la nota mostrada", () => {
  expect([0, 4.94, 4.95, 6.94, 6.95, 10].map((s) => [roundScore(s), scoreColor(s)])).toEqual([
    [0, "red"], [4.9, "red"], [5, "yellow"], [6.9, "yellow"], [7, "green"], [10, "green"],
  ])
})
