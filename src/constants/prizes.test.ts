import { describe, expect, it } from "vitest"
import { PRIZE_CATEGORIES } from "./prizes"

/** RF-91 — Descripciones breves centralizadas; las reglas completas siguen disponibles. */
describe("descripciones de las categorías (RF-91)", () => {
  it("usa exactamente las descripciones breves acordadas", () => {
    expect(Object.fromEntries(PRIZE_CATEGORIES.map((c) => [c.name, c.summary]))).toEqual({
      "Campeón general": "Primer lugar del ranking al cierre del torneo.",
      "Mejor Racha": "Mayor cantidad de victorias consecutivas.",
      "Especialista (OTP)": "Más victorias con un mismo campeón.",
      "Mejor KDA": "Mayor KDA acumulado con más de 100 partidas.",
      Perseverancia: "Penúltimo lugar entre los participantes elegibles.",
      "El Constante": "Más días jugando al menos 3 partidas.",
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
    expect(byId.kda.rules.eligibility).toMatch(/Más de 100 partidas/)
    expect(byId.streak.rules.special).toMatch(/remakes/)
    expect(byId.perseverance.rules.eligibility).toMatch(/últimos 7 días/)
    expect(byId.constant.rules.tiebreak).toMatch(/sorteo/)
  })
})
