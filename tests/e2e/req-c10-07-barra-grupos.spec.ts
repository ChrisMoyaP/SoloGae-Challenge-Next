import { test, expect, relevantErrors } from "./fixtures/test"

test.describe("REQ-RF-C10-07 Redistribución de la barra superior", () => {
  test("tres grupos separados, centrados en vertical y sin desborde, también con el buscador abierto", async ({ page, errorLog }) => {
    const desktop = test.info().project.name === "desktop"
    await page.goto("/")
    await expect(page.getByTestId("tournament-timer")).not.toContainText("—")
    const measure = () => page.evaluate(() => {
      const rects = [".sg-brand", ".sg-nav-links", ".sg-nav-actions"].map((s) => document.querySelector(s)!.getBoundingClientRect()).filter((r) => r.width > 0)
      return {
        gaps: rects.slice(1).map((r, i) => Math.round(r.left - rects[i].right)),
        offCenter: Math.max(...rects.map((r) => Math.abs(r.top + r.height / 2 - 34))),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
    for (const width of desktop ? [901, 1024, 1101, 1280, 1281, 1440, 1920, 2560] : [320, 360, 412, 768]) {
      await page.setViewportSize({ width, height: 800 })
      const m = await measure()
      expect(m.gaps).toHaveLength(desktop ? 2 : 1)
      expect(Math.min(...m.gaps), `${width}px`).toBeGreaterThanOrEqual(desktop ? 20 : 10)
      expect(m.offCenter).toBeLessThanOrEqual(1.5)
      expect(m.overflow, `${width}px`).toBe(0)
      await page.screenshot({ path: `evidencias/capturas/RF-C10-07/${test.info().project.name}/barra-${width}.png`, clip: { x: 0, y: 0, width, height: 70 } })
      await page.getByRole("button", { name: "Buscar jugador" }).click()
      const open = await measure()
      expect(open.overflow, `buscador ${width}px`).toBe(0)
      expect(Math.min(...open.gaps), `buscador ${width}px`).toBeGreaterThanOrEqual(10)
      await page.getByRole("button", { name: "Cerrar búsqueda" }).click()
    }
    if (!desktop) {
      await page.getByRole("navigation", { name: "Navegación móvil" }).getByRole("link", { name: /Ranking/ }).click()
      await expect(page).toHaveURL(/\/ranking$/)
    }
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
