import { test, expect, relevantErrors } from "./fixtures/test"

test.describe("REQ-RF-C10-02 Predicción del ganador", () => {
  test("estimación orientativa, factores explicados y sin datos aparte", async ({ page, evidence, errorLog }) => {
    await page.goto("/ranking")
    const panel = page.locator("#prediccion")
    await expect(panel.getByRole("link")).toHaveCount(4)
    await expect(panel.getByText("0.3%")).toBeVisible()
    await expect(panel.getByTestId("prediction-no-data")).toContainText("MockEpsilon")
    await panel.getByRole("button", { name: "Cómo se calcula la predicción" }).click()
    await expect(page.getByRole("tooltip").getByRole("listitem")).toHaveCount(5)
    await evidence("prediccion")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
