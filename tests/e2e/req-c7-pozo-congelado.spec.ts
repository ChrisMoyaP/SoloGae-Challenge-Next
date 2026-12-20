import { test, expect, relevantErrors } from "./fixtures/test"
import { challenges } from "./fixtures/mock-data"

/**
 * Ciclo 7 — RF-C7-05: el pozo se sirve desde el servidor (/api/challenges → pool): congelado al
 * inicio con los participantes confirmados o calculado mientras no se congela. Sin "pagos
 * confirmados". El cierre aprobado sigue usando el pozo de sus resultados persistidos.
 */
const frozenPool = { status: "frozen", participants: 20, entryFee: 15000, total: 300_000, frozenAt: "2026-11-23T03:10:00.000Z" }
const calculatedPool = { status: "calculated", participants: 23, entryFee: 15000, total: 345_000, frozenAt: null }

test.describe("REQ-RF-C7-05 pozo congelado servido por el servidor", () => {
  test("pozo congelado: Premios e Inicio lo muestran con participantes confirmados", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/challenges", { ...challenges, closure: { status: "open", approvedAt: null, pool: null }, pool: frozenPool })
    await page.goto("/premios")
    await expect(page.getByTestId("prize-pool-basis")).toHaveAttribute("data-basis", "frozen")
    await expect(page.getByTestId("prize-pool-basis")).toHaveText("Pozo congelado")
    await expect(page.getByTestId("prize-pool-total")).toHaveText("$300.000")
    await expect(page.getByText("Participantes confirmados (pozo congelado)")).toBeVisible()
    await expect(page.locator('[data-category-row="champion"] td[data-label="Premio"]')).toHaveText("$150.000")
    await expect(page.locator("main")).not.toContainText(/pagos confirmados/i)
    await evidence("stats-pozo-congelado")

    await page.goto("/")
    await expect(page.getByText(/Pozo congelado:/)).toBeVisible()
    await expect(page.getByText(/20 participantes confirmados \(congelado\)/)).toBeVisible()
    await expect(page.locator("main")).not.toContainText(/pagos confirmados/i)
    await evidence("inicio-pozo-congelado")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("pozo calculado (sin congelar): participantes confirmados no retirados", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/challenges", { ...challenges, closure: { status: "open", approvedAt: null, pool: null }, pool: calculatedPool })
    await page.goto("/premios")
    await expect(page.getByTestId("prize-pool-basis")).toHaveAttribute("data-basis", "calculated")
    await expect(page.getByTestId("prize-pool-basis")).toHaveText("Pozo estimado")
    await expect(page.getByTestId("prize-pool-total")).toHaveText("$345.000")
    await expect(page.getByText("Participantes confirmados (estimación)")).toBeVisible()
    await evidence("stats-pozo-calculado")
    await page.goto("/")
    await expect(page.getByText(/Total estimado:/)).toBeVisible()
    await expect(page.getByText(/23 participantes confirmados ·/)).toBeVisible()
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("cierre aprobado: prevalece el pozo de los resultados definitivos", async ({ page, mockApi, errorLog }) => {
    mockApi("/api/challenges", { ...challenges, closure: { status: "approved", approvedAt: "2026-12-01T15:00:00.000Z", pool: { participants: 20, basis: "frozen" } }, pool: calculatedPool })
    await page.goto("/premios")
    await expect(page.getByTestId("prize-pool-total")).toHaveText("$300.000")
    await expect(page.getByTestId("prize-pool-basis")).toHaveAttribute("data-basis", "frozen")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
