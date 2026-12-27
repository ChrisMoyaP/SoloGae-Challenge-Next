import { describe, expect, it } from "vitest"
import { activityLevel, consistencyLevel, inactivityFactor, predictionWeights, predictShares, type PredictionDay, type PredictionInput } from "./prediction"

const DAY = 86_400_000
const start = new Date("2027-01-15T00:00:00-03:00")
const end = new Date("2027-02-16T00:00:00-03:00")
const cfg = { start, end }
const S = start.getTime()
const NOW = S + 12 * DAY

/** Un día de juego: `games` partidas al mediodía del día `d` (0 = primer día). */
const day = (d: number, games = 4, wins = Math.round(games / 2)): PredictionDay => ({ games, wins, firstMs: S + (d + 0.5) * DAY, lastMs: S + (d + 0.6) * DAY })
const days = (from: number, to: number, games = 4, wins?: number) => Array.from({ length: to - from + 1 }, (_, i) => day(from + i, games, wins))
const player = (over: Partial<PredictionInput> = {}): PredictionInput => ({ rankValue: 2000, baseline: { rankValue: 1950, days: 6 }, days: days(0, 11), ...over })
const total = (xs: (number | null)[]) => xs.reduce<number>((s, x) => s + (x ?? 0), 0)

describe("RF-02 predicción del ganador", () => {
  it.each([
    [0.5, 1], [1, 0.9], [2.9, 0.9], [3, 0.75], [4.9, 0.75], [5, 0.6], [6.9, 0.6], [7, 0.4], [10, 0.4], [10.1, 0.2], [30, 0.2],
  ])("inactividad de %s días → %s", (d, factor) => expect(inactivityFactor(d * DAY)).toBe(factor))

  it("los pesos suman 1 siempre: crecimiento al inicio, propuestos a mitad, rango al cierre", () => {
    for (const t of [0, 0.2, 0.5, 0.8, 1]) expect(Object.values(predictionWeights(t)).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10)
    expect(predictionWeights(0).evolution).toBeGreaterThan(predictionWeights(0).rank)
    expect(predictionWeights(0.5)).toEqual({ rank: 0.4, evolution: 0.25, activity: 0.15, winrate: 0.1, consistency: 0.1 })
    expect(predictionWeights(1).rank).toBeGreaterThan(0.7)
  })

  it("la actividad cae con la pausa y se recupera de a poco al volver", () => {
    const before = days(0, 2)
    expect(activityLevel(before, S, S + 3 * DAY)).toBe(1)
    expect(activityLevel(before, S, S + 11 * DAY)).toBe(0.4)
    expect(activityLevel([...before, day(11, 1)], S, NOW)).toBeCloseTo(0.5, 10)
    expect(activityLevel([...before, day(11, 3)], S, NOW)).toBeCloseTo(0.7, 10)
    expect(activityLevel([...before, day(11, 20)], S, NOW)).toBe(1)
  })

  it("la regularidad no vuelve a penalizar la inactividad actual", () => {
    const played = days(0, 4)
    expect(consistencyLevel(played, S)).toBeCloseTo(6 / 7, 10) // igual hoy que dentro de 10 días
    expect(consistencyLevel([day(0), day(9)], S)).toBeLessThan(0.3)
  })

  it("un jugador inactivo baja frente a uno igual pero activo", () => {
    const [active, idle] = predictShares([player(), player({ days: days(0, 3) })], cfg, NOW)
    expect(active!).toBeGreaterThan(idle!)
    expect(idle!).toBeGreaterThan(20) // la pausa solo reduce un componente, no el total
  })

  it("jugar muchas partidas perdiendo LP no favorece", () => {
    const grinder = player({ baseline: { rankValue: 2150, days: 6 }, days: days(0, 11, 12, 5) })
    const calm = player({ baseline: { rankValue: 2000, days: 6 }, days: days(0, 11, 2, 1) })
    const [g, c] = predictShares([grinder, calm], cfg, NOW)
    expect(c!).toBeGreaterThan(g!)
  })

  it("el winrate considera la muestra: 2-0 no vale como 60-40", () => {
    const small = player({ days: [...days(0, 10, 0, 0), day(11, 2, 2)] })
    const big = player({ days: days(0, 11, 10, 6) })
    const [s, b] = predictShares([small, big], cfg, NOW)
    expect(b!).toBeGreaterThan(s!)
  })

  it("la ventaja de rango pesa más cerca del cierre; el crecimiento, al comienzo", () => {
    const leader = player({ rankValue: 2300, baseline: { rankValue: 2300, days: 6 } })
    const climber = player({ rankValue: 2100, baseline: { rankValue: 1860, days: 6 } })
    const early = predictShares([leader, climber], cfg, S + 7 * DAY)
    const late = predictShares([leader, climber], cfg, end.getTime() - DAY)
    expect(early[1]!).toBeGreaterThan(early[0]!)
    expect(late[0]!).toBeGreaterThan(90)
  })

  it("suma 100 y separa la falta de datos (null) de una opción baja", () => {
    const shares = predictShares([player(), player({ rankValue: 400, baseline: null, days: [] }), player({ rankValue: null, baseline: null })], cfg, NOW)
    expect(total(shares)).toBeCloseTo(100, 8)
    expect(shares[1]!).toBeGreaterThan(0)
    expect(shares[1]!).toBeLessThan(15)
    expect(shares[2]).toBeNull()
  })

  it("sin participantes, sin rangos o antes del inicio no falla", () => {
    expect(predictShares([], cfg, NOW)).toEqual([])
    expect(predictShares([player({ rankValue: null })], cfg, NOW)).toEqual([null])
    expect(total(predictShares([player({ days: [] }), player({ days: [], rankValue: 1500, baseline: null })], cfg, S - 5 * DAY))).toBeCloseTo(100, 8)
  })
})
