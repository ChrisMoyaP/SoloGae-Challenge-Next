import { test, expect, relevantErrors } from "./fixtures/test"

/** RF-108 — Todos los enlaces de contacto llevan al formulario independiente /contacto. */
test.describe("REQ-RF-108 Enlaces de contacto", () => {
  for (const origin of ["/", "/ranking", "/stats", "/reglamento", "/terminos-y-condiciones", "/politica-de-privacidad"]) {
    test(`footer → /contacto desde ${origin}`, async ({ page, errorLog }) => {
      await page.goto(origin)
      const link = page.locator("footer").getByRole("link", { name: "Contacto" })
      await expect(link).toHaveAttribute("href", "/contacto")
      await link.click()
      await expect(page).toHaveURL(/\/contacto$/)
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Contacto")
      expect(relevantErrors(errorLog)).toEqual([])
    })
  }

  test("enlaces del contenido de las páginas informativas", async ({ page, evidence }) => {
    const expected: [string, string][] = [
      ["/reglamento", "/contacto?motivo=reglamento"],
      ["/terminos-y-condiciones", "/contacto"],
      ["/politica-de-privacidad", "/contacto?motivo=privacidad"],
    ]
    for (const [url, href] of expected) {
      await page.goto(url)
      const links = page.locator("main").getByRole("link", { name: "formulario de contacto" })
      expect(await links.count()).toBeGreaterThan(0)
      const hrefs = await links.evaluateAll((els) => els.map((e) => e.getAttribute("href")))
      expect(hrefs.every((h) => h?.startsWith("/contacto")), `${url}: ${hrefs.join(", ")}`).toBe(true)
      expect(hrefs).toContain(href)
      // Ningún enlace lleva a la antigua sección de contacto de los términos.
      await expect(page.locator('a[href*="terminos-y-condiciones#contacto"]')).toHaveCount(0)
    }
    await page.goto("/politica-de-privacidad")
    await page.locator("#derechos").getByRole("link", { name: "formulario de contacto" }).click()
    await expect(page).toHaveURL(/\/contacto\?motivo=privacidad$/)
    await expect(page.getByLabel("Motivo de la consulta")).toHaveValue("privacidad")
    await evidence("contacto-desde-privacidad")
  })

  test("las cuatro páginas informativas responden", async ({ page }) => {
    for (const url of ["/reglamento", "/contacto", "/terminos-y-condiciones", "/politica-de-privacidad"]) {
      const res = await page.goto(url)
      expect(res?.status(), url).toBe(200)
    }
  })
})
