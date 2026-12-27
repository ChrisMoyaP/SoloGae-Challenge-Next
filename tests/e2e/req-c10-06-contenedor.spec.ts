import { test, expect, relevantErrors } from "./fixtures/test"

const PAGES = ["/", "/ranking", "/stats", "/premios", "/reglamento", "/terminos-y-condiciones", "/politica-de-privacidad", "/contacto", "/player/MockAlfa~E2E"]

test.describe("REQ-RF-C10-06 Contenedor general", () => {
  for (const path of PAGES) {
    test(`${path}: 96 % del ancho (máx. 1900 px), márgenes iguales y sin desborde`, async ({ page, errorLog }) => {
      const desktop = test.info().project.name === "desktop"
      await page.goto(path)
      await page.waitForLoadState("networkidle")
      for (const width of desktop ? [2560, 1920, 1440, 1100, 768] : [412, 360, 320]) {
        await page.setViewportSize({ width, height: 900 })
        const m = await page.evaluate(() => {
          const vw = document.documentElement.clientWidth
          const boxes = Array.from(document.querySelectorAll(".sg-navbar-inner, main.sg-container, footer .sg-container")).map((e) => {
            const r = e.getBoundingClientRect()
            return { left: Math.round(r.left), right: Math.round(vw - r.right), width: Math.round(r.width) }
          })
          return { vw, overflow: document.documentElement.scrollWidth - vw, boxes }
        })
        expect(m.overflow, `${path} ${width}px`).toBeLessThanOrEqual(0)
        expect(m.boxes).toHaveLength(3)
        for (const b of m.boxes) {
          expect(Math.abs(b.left - b.right)).toBeLessThanOrEqual(1)
          expect(Math.abs(b.width - (width <= 640 ? m.vw : Math.min(m.vw * 0.96, 1900)))).toBeLessThanOrEqual(1)
        }
        if (path === "/reglamento" && width >= 1440) {
          expect((await page.locator(".sg-legal p").first().boundingBox())!.width).toBeLessThanOrEqual(1100)
        }
        if (width === 1920) {
          const name = path.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "inicio"
          await page.screenshot({ path: `evidencias/capturas/RF-C10-06/desktop/${name}-1920.png`, fullPage: true })
        }
      }
      expect(relevantErrors(errorLog)).toEqual([])
    })
  }
})
