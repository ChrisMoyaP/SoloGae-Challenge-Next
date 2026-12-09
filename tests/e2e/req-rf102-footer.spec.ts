import { test, expect, relevantErrors } from "./fixtures/test"
import { RIOT_LEGAL_NOTICE_EN, RIOT_LEGAL_NOTICE_ES } from "../../src/constants/site"

/** RF-102 — Footer simplificado: secciones, aviso de Riot único (traducción + original compacto), copyright dinámico. */
test.describe("REQ-RF-102 Footer simplificado", () => {
  test("estructura, aviso de Riot una sola vez y año actual", async ({ page, evidence, errorLog }) => {
    await page.goto("/reglamento")
    const footer = page.locator("footer.sg-footer")
    await footer.scrollIntoViewIfNeeded()

    await expect(footer.getByText("Competición independiente de League of Legends")).toBeVisible()
    await expect(footer.getByRole("heading", { name: "Información" })).toBeVisible()
    await expect(footer.getByRole("heading", { name: "Legal" })).toBeVisible()
    for (const name of ["Reglamento del torneo", "Contacto", "Términos y condiciones", "Política de privacidad"]) {
      await expect(footer.getByRole("link", { name })).toBeVisible()
    }

    // Aviso de Riot: traducción y original visibles, una sola vez cada uno, sin <details>.
    await expect(footer.getByText(RIOT_LEGAL_NOTICE_ES, { exact: true })).toHaveCount(1)
    const original = footer.locator('[lang="en"]')
    await expect(original).toHaveCount(1)
    await expect(original).toHaveText(RIOT_LEGAL_NOTICE_EN)
    await expect(original).toBeVisible()
    await expect(footer.locator("details")).toHaveCount(0)
    await expect(footer).toContainText(`© ${new Date().getFullYear()} SoloGae`)

    // Comparable con evidencias/capturas/RF-102/<proyecto>/footer-anterior.png (capturado antes del cambio).
    await footer.screenshot({ path: `evidencias/capturas/RF-102/${test.info().project.name}/footer-nuevo.png`, animations: "disabled" })
    await evidence("footer-nuevo-pagina-completa")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("el aviso de Riot no se duplica en términos y condiciones", async ({ page }) => {
    await page.goto("/terminos-y-condiciones")
    await expect(page.getByText(RIOT_LEGAL_NOTICE_EN, { exact: true })).toHaveCount(1)
    await expect(page.locator("main").getByText(RIOT_LEGAL_NOTICE_EN)).toHaveCount(0)
  })
})
