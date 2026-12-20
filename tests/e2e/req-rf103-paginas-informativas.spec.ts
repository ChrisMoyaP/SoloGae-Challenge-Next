import { test, expect, relevantErrors } from "./fixtures/test"

/**
 * RF-103 / RF-105 / RF-106 / RF-107 — Páginas informativas: cada una cumple una función distinta,
 * sin contenido repetido, con índice de navegación y enlaces cruzados correctos.
 */
test.describe("REQ-RF-103 Reglamento", () => {
  test("solo normas de la competición, con índice y constantes", async ({ page, evidence, errorLog }) => {
    await page.goto("/reglamento")
    await expect(page.getByRole("heading", { level: 1 })).toContainText("REGLAMENTO")
    const main = page.locator("main")
    const toc = main.getByRole("navigation", { name: "Contenido" })
    // Ciclo 6 (revisión contra el PDF): 14 secciones como el documento oficial (sanciones, DuoQ, suspensiones y
    // aceptación separadas) más la descarga del PDF. Antes: 11. Ciclo 8: + juego limpio (sección 9) → 16.
    await expect(toc.getByRole("link")).toHaveCount(16)

    for (const text of [
      "15 de enero de 2027", "15 de febrero de 2027", "10 de enero de 2027", "$15.000 CLP", "America/Santiago",
      "50 % del pozo", "100 partidas válidas", "segundo lugar elegible", "Una partida 0/0/0 no es",
      "sorteo verificable", "Suspensión de un día",
    ]) {
      await expect(main).toContainText(text)
    }
    // Ciclo 5 (RF-114/RF-125): Elo máximo confirmado por la organización; sin recuadros pendientes.
    await expect(main).toContainText("Elo máximo")
    await expect(main).toContainText("Maestro con 100 LP")
    await expect(main.locator(".sg-legal-pending")).toHaveCount(0)
    // Sin repetir términos ni privacidad: la única referencia externa es el formulario de contacto.
    await expect(main.getByRole("link", { name: /términos/i })).toHaveCount(0)
    await expect(main.getByRole("link", { name: /privacidad/i })).toHaveCount(0)
    await expect(main.getByRole("link", { name: "formulario de contacto" })).toHaveAttribute("href", "/contacto?motivo=reglamento")

    // El índice navega a la sección.
    await toc.getByRole("link", { name: "6. Categorías de premios" }).click()
    await expect(page).toHaveURL(/#categorias$/)
    await page.evaluate(() => window.scrollTo(0, 0))
    await evidence("reglamento")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-105 Términos y condiciones", () => {
  test("seis secciones sobre el uso de la plataforma, sin reglas competitivas", async ({ page, evidence, errorLog }) => {
    await page.goto("/terminos-y-condiciones")
    const main = page.locator("main")
    // Ciclo 5 (RF-127): seis secciones.
    await expect(main.locator(".sg-legal-section")).toHaveCount(6)
    await expect(main).toContainText("persona natural")
    await expect(main.locator(".sg-legal-pending")).toHaveCount(0)
    await expect(main).toContainText("Última actualización")
    await expect(main).toContainText("Abusar del formulario de contacto")
    // No repite premios, montos, desempates ni sanciones del reglamento.
    for (const text of ["50 %", "$15.000", "Desempate", "Perseverancia", "Suspensión de un día"]) {
      await expect(main).not.toContainText(text)
    }
    await expect(main.getByRole("link", { name: "reglamento del torneo" })).toHaveAttribute("href", "/reglamento")
    await evidence("terminos")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-106 Política de privacidad", () => {
  test("datos reales, público/privado, terceros, derechos y canal de privacidad", async ({ page, evidence, errorLog }) => {
    await page.goto("/politica-de-privacidad")
    const main = page.locator("main")
    // Ciclo 5 (RF-128): versión breve en siete secciones, con las decisiones confirmadas.
    await expect(main.locator(".sg-legal-section")).toHaveCount(7)
    for (const text of [
      "PUUID", "localStorage", "sessionStorage", "Resend", "Vercel", "Neon", "Twitch", "portabilidad", "Ley 21.719",
      "persona natural", "Google Forms", "PayPal", "12 meses", "5 días hábiles", "siguen visibles",
    ]) {
      await expect(main).toContainText(text)
    }
    await expect(main.locator(".sg-legal-pending")).toHaveCount(0)
    await expect(main).not.toContainText("cumple completamente")
    const rights = main.locator("#derechos")
    await expect(rights.getByRole("link", { name: "formulario de contacto" })).toHaveAttribute("href", "/contacto?motivo=privacidad")
    // No repite el reglamento.
    await expect(main).not.toContainText("Desempate")
    await evidence("privacidad")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-107 Coherencia de páginas informativas", () => {
  test("capturas en las resoluciones de referencia", async ({ page, evidence, errorLog }) => {
    test.skip(test.info().project.name !== "desktop", "Recorre las 6 resoluciones desde un solo proyecto")
    test.setTimeout(240_000)
    const sizes = [[1920, 1080], [1440, 900], [1280, 720], [768, 1024], [390, 844], [360, 800]] as const
    const pages = [["/reglamento", "reglamento"], ["/terminos-y-condiciones", "terminos"], ["/politica-de-privacidad", "privacidad"], ["/contacto", "contacto"]] as const
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h })
      for (const [url, name] of pages) {
        await page.goto(url)
        await expect(page.locator("main h1")).toBeVisible()
        // Sin desbordamiento horizontal.
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect(overflow, `${name} ${w}x${h}`).toBeLessThanOrEqual(1)
        await evidence(`${name}-${w}x${h}`)
      }
    }
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
