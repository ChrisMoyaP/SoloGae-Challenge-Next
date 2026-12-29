import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { calcRankValue } from "@/utils/calcRankValue"
import { generateDataset } from "./generate"

const ds = generateDataset()
const valid = (pid: string) => ds.matches.filter((m) => m.participantId === pid && !m.onlyIn && m.gameDuration >= 300)
const byAlias = (alias: string) => ds.participants.find((p) => p.alias === alias)!
const DAY = 86_400_000
const start = Date.parse(ds.event.start)

/** RF-85 — Datos ficticios reproducibles con los casos especiales exigidos. */
describe("generador de datos ficticios", () => {
  it("es determinista para la misma semilla y cambia con otra", () => {
    const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex")
    expect(hash(generateDataset())).toBe(hash(ds))
    expect(hash(generateDataset({ seed: 7 }).matches)).not.toBe(hash(ds.matches))
  })

  it("cumple los volúmenes pedidos", () => {
    // 20 perfiles originales + 5 del ciclo 5 (RF-126: Especialista 49/50/51, variado y suspensiones).
    expect(ds.participants).toHaveLength(25)
    expect(new Set(ds.participants.map((p) => p.region)).size).toBeGreaterThanOrEqual(4)
    expect(ds.matches.length).toBeGreaterThan(3500)
    // ≤ 640 instantáneas para los 20 perfiles originales; los 5 del ciclo 5 agregan ≤ 32 cada uno.
    const original = new Set(ds.participants.slice(0, 20).map((p) => p.id))
    expect(ds.snapshots.filter((s) => original.has(s.participantId)).length).toBeLessThanOrEqual(640)
    expect(ds.snapshots.length).toBeLessThanOrEqual(640 + 5 * 32)
    expect(new Set(ds.matches.map((m) => m.championName)).size).toBeGreaterThanOrEqual(60)
    expect(ds.event.days).toBe(31)
    expect(ds.streams.filter((s) => s.initiallyLive)).toHaveLength(3)
  })

  it("todos parten en Hierro IV y suben hasta el tramo Oro III – Maestro 300 LP; incluye estados especiales", () => {
    const ranked = ds.participants.filter((p) => p.startRank)
    expect(ranked).toHaveLength(24)
    for (const p of ranked) {
      expect(p.startRank, p.alias).toEqual({ tier: "IRON", rank: "IV", lp: 0 })
      const last = ds.snapshots.filter((s) => s.participantId === p.id && s.takenAt <= ds.event.defaultSimulatedNow).at(-1)!
      const value = calcRankValue(last.tier, last.rank, last.lp)
      expect(value, p.alias).toBeGreaterThanOrEqual(calcRankValue("GOLD", "III", 0))
      expect(value, p.alias).toBeLessThanOrEqual(calcRankValue("MASTER", "I", 300))
    }
    const count = (s: string) => ds.participants.filter((p) => p.competitionStatus === s).length
    expect(count("suspended")).toBe(1)
    expect(count("disqualified")).toBe(1)
    expect(count("withdrawn")).toBe(2)
  })

  it("tiene participantes con 0, pocas, 99, 100, 101 y más de 200 partidas válidas", () => {
    expect(valid(byAlias("Recién Llegado").id)).toHaveLength(0)
    expect(valid(byAlias("Retirada Temprana").id)).toHaveLength(6)
    expect(valid(byAlias("Umbral 99").id)).toHaveLength(99)
    expect(valid(byAlias("Umbral 100").id)).toHaveLength(100)
    expect(valid(byAlias("Umbral 101").id)).toHaveLength(101)
    expect(valid(byAlias("Aurora Boreal").id).length).toBeGreaterThan(200)
  })

  it("incluye remakes, partidas 0/0/0, KDA perfecto, cerca de medianoche y recuperadas tarde", () => {
    const tagged = (t: string) => ds.matches.filter((m) => m.tags.includes(t))
    expect(tagged("remake").every((m) => m.gameDuration < 300)).toBe(true)
    expect(tagged("remake").length).toBeGreaterThan(5)
    expect(tagged("zero").every((m) => m.kills + m.deaths + m.assists === 0 && m.gameDuration >= 300)).toBe(true)
    expect(tagged("perfect").length).toBeGreaterThan(50)
    expect(tagged("near-midnight").length).toBeGreaterThan(10)
    const retro = tagged("retroactive")
    expect(retro.length).toBeGreaterThan(0)
    expect(retro.every((m) => Date.parse(m.ingestedAt) - m.gameStartTimestamp > DAY / 2)).toBe(true)
  })

  it("los gemelos de KDA solo difieren en la partida de desempate", () => {
    const a = ds.matches.filter((m) => m.participantId === byAlias("Kraken Azul").id)
    const b = ds.matches.filter((m) => m.participantId === byAlias("Kraken Rojo").id)
    const sum = (ms: typeof a, k: "kills" | "deaths" | "assists") => ms.reduce((s, m) => s + m[k], 0)
    expect(sum(b, "deaths")).toBe(sum(a, "deaths") + 1)
    expect(sum(b, "kills")).toBe(sum(a, "kills"))
    expect(b.filter((m) => m.variants?.kdaTie)).toHaveLength(1)
  })

  it("hay días sin snapshots aunque haya partidas, y el rango sube y baja", () => {
    const day9 = new Date(start + 8 * DAY + 3 * 3_600_000).toISOString().slice(0, 10)
    expect(ds.snapshots.some((s) => s.date === day9)).toBe(false)
    const aurora = ds.snapshots.filter((s) => s.participantId === byAlias("Hierro Nocturno").id).map((s) => s.lp)
    const deltas = aurora.slice(1).map((lp, i) => lp - aurora[i])
    expect(deltas.some((d) => d > 0)).toBe(true)
    expect(deltas.some((d) => d < 0)).toBe(true)
  })

  it("solo usa identificadores ficticios (etiqueta SIM, PUUID sim-*)", () => {
    expect(ds.participants.every((p) => p.tagLine === "SIM" && p.puuid.startsWith("sim-puuid-"))).toBe(true)
    expect(ds.streams.every((s) => s.twitchUsername.startsWith("sim_"))).toBe(true)
  })
})
