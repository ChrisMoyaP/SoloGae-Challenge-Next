import { test, expect, relevantErrors } from "./fixtures/test"
import { challenges } from "./fixtures/mock-data"

/**
 * Ciclo 6 — decisiones D1/D3/D7/D8/D9: cierre del torneo, pozo insuficiente, El Constante y
 * reglamento. Datos ficticios (fixtures); el periodo de pruebas ya terminó.
 */
test.describe("REQ-RF-C6-14 cierre del torneo", () => {
  test("cierre aprobado: aviso de resultados definitivos y ranking congelado", async ({ page, evidence, errorLog }) => {
    await page.goto("/ranking")
    await expect(page.getByTestId("closure-notice")).toHaveAttribute("data-closure", "approved")
    await expect(page.getByTestId("closure-notice")).toContainText("Resultados definitivos aprobados")
    await evidence("ranking-cierre-aprobado")
    await page.goto("/stats")
    await expect(page.getByTestId("closure-notice")).toContainText("congelados")
    await expect(page.getByTestId("result-champion")).toHaveAttribute("data-outcome", "final")
    // Montos asignados: página Premios.
    await page.goto("/premios")
    await expect(page.getByTestId("closure-notice")).toContainText("congelados")
    await expect(page.getByTestId("prize-assigned-pending")).toContainText("Asignado a ganadores definitivos")
    await evidence("stats-cierre-aprobado")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("sin captura del rango definitivo: resultados provisionales aunque el torneo haya terminado", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/challenges", { ...challenges, closure: { status: "open", approvedAt: null, pool: null } })
    await page.goto("/stats")
    await expect(page.getByTestId("closure-notice")).toHaveAttribute("data-closure", "open")
    await expect(page.getByTestId("closure-notice")).toContainText("provisionales")
    // El candidato provisional es la fila destacada: ya no se repite en una línea aparte.
    await expect(page.locator('[data-category="champion"]')).toHaveAttribute("data-outcome", "provisional")
    await expect(page.locator('[data-category="runner_up"] .chl-board li.leader')).toHaveCount(1)
    await expect(page.getByTestId("result-runner_up")).toHaveCount(0)
    await page.goto("/premios")
    await expect(page.getByTestId("closure-notice")).toHaveAttribute("data-closure", "open")
    await expect(page.getByTestId("prize-assigned-pending")).toHaveCount(0)
    await evidence("stats-cierre-pendiente")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("rango capturado, pendiente de aprobación", async ({ page, mockApi, errorLog }) => {
    mockApi("/api/challenges", { ...challenges, closure: { status: "captured", approvedAt: null, pool: null } })
    await page.goto("/ranking")
    await expect(page.getByTestId("closure-notice")).toContainText("pendientes de la aprobación")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-C6-07 pozo insuficiente y reglamento", () => {
  test("cierre aprobado con pozo fijado: usa los pagos de los resultados persistidos", async ({ page, mockApi, errorLog }) => {
    mockApi("/api/challenges", { ...challenges, closure: { status: "approved", approvedAt: "2026-12-01T15:00:00.000Z", pool: { participants: 20, basis: "confirmed" } } })
    await page.goto("/premios")
    await expect(page.getByTestId("prize-pool-total")).toHaveText("$300.000")
    await expect(page.locator('[data-category-row="champion"] td[data-label="Premio"]')).toHaveText("$150.000")
    await expect(page.getByTestId("prize-reduced")).toHaveCount(0)
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("reglamento: pozo insuficiente, cierre, sin invitados y El Constante", async ({ page, evidence, errorLog }) => {
    await page.goto("/reglamento")
    await expect(page.getByRole("heading", { name: "Pozo insuficiente" })).toBeVisible()
    await expect(page.getByText(/Campeón general \$37\.500; Top 2 \$30\.000; El Constante \$7\.500/)).toBeVisible()
    await expect(page.getByRole("heading", { name: "Cierre del torneo" })).toBeVisible()
    await expect(page.getByText(/prohibido iniciar nuevas partidas clasificatorias/)).toBeVisible()
    await expect(page.getByText(/no inventa ni reconstruye LP sin evidencia/)).toBeVisible()
    // Cierre del ciclo 6 (reemplaza D9): sin invitados gratuitos; cada participante confirmado aporta su inscripción.
    await expect(page.locator("main")).not.toContainText(/invitad/i)
    await expect(page.getByText(/inscripción de \$15\.000 CLP de cada participante confirmado/)).toBeVisible()
    await expect(page.getByText(/El Campeón general conserva su 50 % del pozo: no recibe montos redistribuidos/)).toBeVisible()
    await expect(page.getByText(/Excluye al Top 1 y al Top 2; quien gana Racha/)).toBeVisible()
    await expect(page.getByText(/se suma al Campeón general/)).toHaveCount(0)
    await evidence("reglamento-ciclo6")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
