import { describe, expect, it } from "vitest"
import { recordAdministrativeResolution } from "./draw-record.mjs"

/** RF-120 / RF-122 — Resolución administrativa: validaciones previas. Sin base de datos (sql falso). */
function fakeSql() {
  const calls: { text: string; values: unknown[] }[] = []
  const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ text: strings.join("?"), values })
    return Promise.resolve([{ id: "x" }])
  }
  // Solo se usa como plantilla etiquetada: el tipo completo de Neon no hace falta.
  return { sql: sql as unknown as Parameters<typeof recordAdministrativeResolution>[0], calls }
}

const A = { gameName: "Alfa", tagLine: "LAS" }
const B = { gameName: "Beta", tagLine: "LAS" }
const base = { eventKey: "2027-01-15..2027-02-16", candidates: [A, B], winner: B, method: "Acuerdo publicado", verification: "Acta 1" }

describe("recordAdministrativeResolution", () => {
  it("registra Campeón general o Top 2 de forma inmutable (ON CONFLICT DO NOTHING)", async () => {
    for (const category of ["champion", "runner_up"] as const) {
      const { sql, calls } = fakeSql()
      expect(await recordAdministrativeResolution(sql, { ...base, category })).toEqual({ recorded: true })
      expect(calls[0].text).toContain("INSERT INTO prize_draws")
      expect(calls[0].text).toContain("ON CONFLICT (category, event_key) DO NOTHING")
      expect(calls[0].values[0]).toBe(category)
    }
  })

  it("rechaza categorías no admitidas, menos de dos empatados, ganador fuera del empate o sin verificación", async () => {
    const { sql, calls } = fakeSql()
    await expect(recordAdministrativeResolution(sql, { ...base, category: "constant" as "champion" })).rejects.toThrow(/no admitida/)
    // Ciclo 6: Perseverancia ya no existe.
    await expect(recordAdministrativeResolution(sql, { ...base, category: "perseverance" as "champion" })).rejects.toThrow(/no admitida/)
    await expect(recordAdministrativeResolution(sql, { ...base, category: "champion", candidates: [B] })).rejects.toThrow(/dos empatados/)
    await expect(recordAdministrativeResolution(sql, { ...base, category: "champion", winner: { gameName: "Otro", tagLine: "X" } })).rejects.toThrow(/entre los empatados/)
    await expect(recordAdministrativeResolution(sql, { ...base, category: "champion", verification: " " })).rejects.toThrow(/verificación/)
    expect(calls).toHaveLength(0)
  })
})
