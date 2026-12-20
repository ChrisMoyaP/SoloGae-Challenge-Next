import { describe, expect, it } from "vitest"
import { PRIZE_CATEGORIES } from "./prizes"

/** RF-91 — Descripciones breves centralizadas; las reglas completas siguen disponibles. */
describe("descripciones de las categorías (RF-91)", () => {
  it("usa exactamente las descripciones breves acordadas", () => {
    expect(Object.fromEntries(PRIZE_CATEGORIES.map((c) => [c.name, c.summary]))).toEqual({
      "Campeón general": "Primer lugar del ranking al cierre del torneo.",
      "Top 2": "Segundo lugar del ranking al cierre del torneo.",
      "El Constante": "Más días jugando al menos 3 partidas.",
      "Mejor Racha": "Mayor cantidad de victorias consecutivas.",
      "Especialista (OTP)": "Más victorias con un mismo campeón.",
      "Mejor KDA": "Mayor KDA acumulado con al menos 100 partidas.",
    })
  })

  it("cada categoría conserva la descripción completa, criterios, desempate y requisitos", () => {
    for (const c of PRIZE_CATEGORIES) {
      expect(c.description.length).toBeGreaterThan(c.summary.length - 1)
      expect(c.rules.ranking).not.toBe("")
      expect(c.rules.tiebreak).not.toBe("")
      expect(c.rules.eligibility).toMatch(/descalificado/)
    }
    const byId = Object.fromEntries(PRIZE_CATEGORIES.map((c) => [c.id, c]))
    expect(byId.kda.rules.eligibility).toMatch(/Al menos 100 partidas/)
    expect(byId.streak.rules.special).toMatch(/remakes/)
    expect(byId.specialist.rules.eligibility).toMatch(/Sin mínimo de partidas/)
    expect(byId.runner_up.allocation).toEqual({ kind: "fixed", amount: 30_000 })
    expect(byId.constant.allocation).toEqual({ kind: "fixed", amount: 15_000 })
    expect(byId.constant.rules.tiebreak).toMatch(/sorteo/)
    expect(byId).not.toHaveProperty("perseverance")
  })

  it("RF-C6-06 — reglas de acumulación vigentes", async () => {
    const { PRIZE_ACCUMULATION_RULES } = await import("./prizes")
    const text = PRIZE_ACCUMULATION_RULES.join(" ")
    expect(text).toMatch(/Top 2: puede ganar además Mejor Racha, Especialista \(OTP\) y Mejor KDA, pero no El Constante/)
    // D7 (ciclo 6): El Constante excluye solo al Top 1 y al Top 2.
    expect(text).toMatch(/El Constante: un único ganador; excluye al Top 1 y al Top 2\. Quien gana Racha, Especialista o KDA también puede ganarlo/)
    expect(text).toMatch(/también junto con El Constante/)
    expect(text).not.toMatch(/Perseverancia/)
  })
})
