import { test, expect, relevantErrors } from "./fixtures/test"

test.describe("REQ-RF-C10-01 Tendencia de LP en 24 h", () => {
  test("positivo en verde, negativo en rojo, 0 LP sin variación y guion solo sin datos", async ({ page, evidence, errorLog }) => {
    await page.goto("/ranking")
    const cells = page.locator('td[data-label="Tendencia"]')
    await expect(cells).toHaveText(["↑ +12 LP", "↓ -8 LP", "0 LP", "↑ +21 LP", "—"])
    const color = (i: number) => cells.nth(i).locator("[class^=trend-]").last().evaluate((e) => getComputedStyle(e).color)
    expect(await color(0)).toBe("rgb(21, 86, 74)") // Classic: verde de victoria sobre pergamino
    expect(await color(1)).toBe("rgb(140, 37, 34)")
    await cells.first().getByRole("button").click()
    await expect(page.getByRole("tooltip")).toContainText("últimas 24 horas")
    await expect(page.getByRole("tooltip")).toContainText("27 nov., 12:00")
    await evidence("tendencia-24h")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
