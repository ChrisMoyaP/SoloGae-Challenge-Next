import { test, expect, relevantErrors } from "./fixtures/test"

test.describe("REQ-RF-C10-03 Pozo y contador en la barra superior", () => {
  test("visibles al navegar y al desplazarse, sin solapes ni desborde", async ({ page, evidence, errorLog }) => {
    await page.clock.install({ time: new Date("2026-11-27T12:00:00-03:00") })
    await page.goto("/")
    const box = page.getByTestId("tournament-indicators")
    await expect(box.getByRole("link")).toContainText("$75.000")
    await expect(page.getByTestId("tournament-timer")).toContainText(/Termina en\s*3d 1[12]h/)

    const mobile = test.info().project.name === "mobile"
    for (const width of mobile ? [320, 360, 412] : [768, 901, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 800 })
      const problems = await page.evaluate(() => {
        const kids = Array.from(document.querySelectorAll(".sg-brand, .sg-nav-links, .sg-indicators, .sg-nav-actions > .sg-icon-btn")).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0)
        const overlap = kids.some((a, i) => kids.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1))
        return { overlap, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }
      })
      expect(problems, `${width}px`).toEqual({ overlap: false, overflow: 0 })
      await page.screenshot({ path: `evidencias/capturas/RF-C10-03/${test.info().project.name}/barra-${width}.png`, clip: { x: 0, y: 0, width, height: 70 } })
    }
    await page.getByRole("button", { name: "Buscar jugador" }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    await page.getByRole("button", { name: "Cerrar búsqueda" }).click()
    await box.getByRole("link").click()
    await expect(page).toHaveURL(/\/premios$/)
    await page.mouse.wheel(0, 900)
    await expect(box).toBeInViewport()
    await evidence("premios-con-barra")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("antes de comenzar y al finalizar", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-11-05T19:41:00-03:00") })
    await page.goto("/reglamento")
    await expect(page.getByTestId("tournament-timer")).toContainText(/Comienza en\s*17d 04h/)
    await page.clock.setFixedTime(new Date("2026-12-02T00:00:00-03:00"))
    await page.reload()
    await expect(page.getByTestId("tournament-timer")).toContainText("Finalizado")
  })
})
