import { test, expect, relevantErrors } from "./fixtures/test"
import { MOCK_ALIASES } from "./fixtures/mock-data"

test.describe("REQ-RF-110 Textos en español", () => {
  test("navegación y tabla sin textos en inglés innecesarios", async ({ page, errorLog, evidence }) => {
    await page.goto("/ranking")
    await expect(page.locator("table").first()).toBeVisible()
    await expect(page.locator("main")).not.toContainText(/\bStats\b|\bOffline\b|Consultando Riot API/)
    if (test.info().project.name === "mobile") {
      await expect(page.locator(".sg-mobile-tabbar")).toContainText("Desafíos")
      await expect(page.locator(".sg-mobile-tabbar")).not.toContainText("Stats")
    }
    await evidence("ranking-textos")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-111 Fechas y horarios", () => {
  test("el periodo del torneo se muestra sin segundos", async ({ page, evidence, errorLog }) => {
    await page.goto("/")
    // RF-04 (ciclo 10): el periodo pasó de la tarjeta de Inicio al contador de la barra superior.
    const timer = page.getByTestId("tournament-timer")
    // Periodo E2E: [23-nov-2026, 1-dic-2026) → último instante 30 nov. 23:59:59 (se muestra sin segundos).
    await expect(timer).toHaveAttribute("title", /^23 nov\. 2026 – 30 nov\. 2026, 23:59 h/)
    await expect(page.locator("body")).not.toContainText("23:59:59")
    await evidence("inicio-periodo-sin-segundos")
    await page.goto("/reglamento")
    await expect(page.locator("main")).toContainText("15 de febrero de 2027")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-112 Explicación del pozo", () => {
  // Navegación (dic-2026): la explicación del pozo pasó del tooltip de Desafíos a un bloque visible en
  // /premios y luego a un desplegable (dic-2026). Mismo contenido; el comportamiento del tooltip lo cubre PrizePoolRules.test.tsx.
  test("Premios muestra las reglas de reparto del pozo en un desplegable, sin duplicarse en Desafíos", async ({ page, evidence, errorLog }) => {
    await page.goto("/premios")
    const pool = page.locator(".chl-pool")
    await expect(pool.getByTestId("prize-pool-total")).not.toHaveText("…")
    await expect(pool.locator(".chl-footnote")).toHaveCount(0)
    await expect(pool.getByText("Pozo estimado").first()).toBeVisible()

    const rules = page.locator('[data-rules="pool"]')
    await expect(rules.getByText("50 % del pozo.")).toBeHidden()
    await rules.locator("summary").click()
    await expect(rules.getByText("50 % del pozo.")).toBeVisible()
    await expect(rules).toContainText("50 % del pozo.")
    // Ciclo 6 (RF-C6-07): Top 2 y El Constante fijos; el saldo, en tercios.
    await expect(rules).toContainText("Top 2: $30.000. El Constante: $15.000.")
    await expect(rules).toContainText("partes iguales entre Mejor Racha, Especialista y Mejor KDA")
    await expect(rules).not.toContainText("Perseverancia")
    await expect(rules).toContainText("orden fijo")
    await evidence("pozo-reglas")

    await page.goto("/stats")
    await expect(page.getByText("Cómo se reparte el pozo")).toHaveCount(0)
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-113 Datos simulados (preparación DEMO)", () => {
  test("en esta rama no aparecen indicaciones de datos simulados", async ({ page, errorLog }) => {
    await page.goto("/")
    await expect(page.getByTestId("simulated-stats-notice")).toHaveCount(0)
    await expect(page.getByTestId("real-stream-notice")).toHaveCount(0)
    await page.goto(`/player/${MOCK_ALIASES[0]}~E2E`)
    await expect(page.locator("main, .player-page").first()).toBeVisible()
    await expect(page.getByText("Estadísticas simuladas para esta demostración")).toHaveCount(0)
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
