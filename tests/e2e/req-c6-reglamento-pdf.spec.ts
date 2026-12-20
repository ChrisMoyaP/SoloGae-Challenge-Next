import { readFileSync } from "node:fs"
import path from "node:path"
import { test, expect, relevantErrors } from "./fixtures/test"

/**
 * Ciclo 6 — revisión del reglamento contra el PDF oficial (public/documentos/reglamento-sologae-2.pdf):
 * requisitos de cuenta corregidos, secciones recuperadas y descarga del documento.
 */
test.describe("REQ-RF-C6-11 reglamento revisado contra el PDF", () => {
  test("requisitos de cuenta: cuenta nueva recomendada, no obligatoria", async ({ page, evidence, errorLog }) => {
    await page.goto("/reglamento")
    const section = page.locator("#requisitos")
    for (const text of [
      "una sola cuenta de competición", "propia y declarada en la inscripción", "No hay Elo mínimo",
      "Maestro con 100 LP", "considerando especialmente el historial", "es obligatorio",
      "Se recomienda competir con una cuenta nueva, pero no es obligatorio", "Platino 1 o inferior",
      "salvo aprobación expresa de la organización", "revisa manualmente la elegibilidad de cada participante",
      "Está prohibido compartir la cuenta de competición", "No se permite cambiar la cuenta de competición",
    ]) {
      await expect(section).toContainText(text)
    }
    for (const old of ["debe ser una cuenta nueva", "nunca haya jugado clasificatorias", "temporada competitiva completa"]) {
      await expect(page.locator("main")).not.toContainText(old)
    }
    await section.scrollIntoViewIfNeeded()
    await evidence("reglamento-cuentas")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("secciones del PDF recuperadas: DuoQ, suspensiones, consultas y aceptación", async ({ page, evidence, errorLog }) => {
    await page.goto("/reglamento")
    const main = page.locator("main")
    await expect(main).toContainText("competencia amistosa de League of Legends que premia el rendimiento")
    await expect(main).toContainText("jugadas con la cuenta inscrita")
    await expect(main).toContainText("Ejemplo: 20 participantes")
    await expect(page.locator("#sanciones")).toContainText("basadas únicamente en estadísticas o en coincidencias de partidas")
    const duoq = page.locator("#duoq")
    for (const text of [
      "participe o no en SoloGae", "hasta tres partidas seguidas", "no constituye sanción automática",
      "Si la coincidencia fue casual, no hay sanción", "no se restan LP ni se invalidan partidas",
      "Jugar DuoQ con otra cuenta", "la revisión y la sanción son manuales",
    ]) {
      await expect(duoq).toContainText(text)
    }
    await expect(page.locator("#suspensiones")).toContainText("no se borran del registro")
    await expect(page.locator("#consultas")).toContainText("identificación de la partida, fecha")
    const acceptance = page.locator("#aceptacion")
    await expect(acceptance).toContainText("La inscripción implica aceptar íntegramente este reglamento")
    await expect(acceptance).toContainText("sin alterar de forma retroactiva")
    await expect(acceptance).toContainText("no cuenta con el respaldo de Riot Games")
    await duoq.scrollIntoViewIfNeeded()
    await evidence("reglamento-duoq")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("descarga del reglamento en PDF actualizado, sin advertencia de diferencias", async ({ page, request, evidence, errorLog }) => {
    await page.goto("/reglamento")
    const link = page.getByTestId("rules-pdf")
    await expect(link).toHaveAttribute("href", "/documentos/reglamento-sologae-2.pdf")
    await expect(link).toHaveAttribute("download", "")
    const res = await request.get("/documentos/reglamento-sologae-2.pdf")
    expect(res.status()).toBe(200)
    expect(res.headers()["content-type"]).toContain("application/pdf")
    const pdf = (await res.body()).toString("latin1")
    expect(pdf.startsWith("%PDF-")).toBe(true)
    expect(pdf).toContain("/Count 8") // Ciclo 8: + página de juego limpio
    expect(pdf).toContain("/Title (Reglamento SoloGae 2)")
    const section = page.locator("#descarga")
    await expect(section).toContainText("El documento contiene las mismas reglas de esta página")
    for (const old of ["prevalece esta página", "el PDF exige"]) await expect(page.locator("main")).not.toContainText(old)
    await section.scrollIntoViewIfNeeded()
    await evidence("reglamento-descarga")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("el PDF tiene las mismas reglas que la página web", async ({ page, errorLog }) => {
    // Fuente del PDF: scripts/docs/reglamento-pdf.html. Cada oración de sus párrafos y viñetas debe aparecer en
    // /reglamento; solo se omiten los bloques marcados con data-web-differs (mismo contenido con otro formato).
    const source = readFileSync(path.join(process.cwd(), "scripts", "docs", "reglamento-pdf.html"), "utf8")
    await page.goto("/reglamento")
    const web = (await page.locator("main").innerText()).replace(/\s+/g, " ")
    const sentences = await page.evaluate((html) => {
      const doc = new DOMParser().parseFromString(html, "text/html")
      return [...doc.querySelectorAll(".content li, .content p")]
        .filter((el) => !el.closest("[data-web-differs]"))
        .flatMap((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim().split(/(?<=[.;:])\s+(?=[A-ZÁÉÍÓÚÑ0-9(])/))
        .map((t) => t.replace(/[.;:]$/, "").trim())
        .filter((t) => t.length > 0)
    }, source)
    expect(sentences.length).toBeGreaterThan(100)
    const missing = sentences.filter((t) => !web.includes(t))
    expect(missing).toEqual([])
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-C8-04 reglamento: verificación de identidad competitiva y juego limpio", () => {
  test("sección 9 con las tres modalidades en orden; el resto se renumera sin otros cambios", async ({ page, evidence, errorLog }) => {
    await page.goto("/reglamento")
    const section = page.locator("#juego-limpio")
    await expect(section.getByRole("heading", { name: "9. Verificación de identidad competitiva y juego limpio" })).toBeVisible()
    await expect(section).toContainText("quedando prohibido permitir que terceros jueguen en su nombre")
    const items = section.locator("ol > li")
    await expect(items).toHaveCount(3)
    await expect(items.nth(0)).toContainText("Transmisión pública: transmitir sus partidas a través del canal de Twitch, Kick o YouTube")
    await expect(items.nth(1)).toContainText("Transmisión mediante Discord")
    await expect(items.nth(2)).toContainText("check-in antes de comenzar su sesión de juego y un check-out al finalizarla")
    await expect(section).toContainText("por sesión de juego, no por cada partida")
    await expect(page.locator("#sanciones h2")).toHaveText("10. Sanciones generales")
    await expect(page.locator("#aceptacion h2")).toHaveText("15. Aceptación y situaciones excepcionales")
    await expect(page.locator("#conducta")).toContainText("(ver la sección 11)")
    await section.scrollIntoViewIfNeeded()
    await evidence("reglamento-juego-limpio")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-C8-05 Inicio: predicción resumida", () => {
  test("el enlace de la predicción lleva a la sección de predicción en Ranking", async ({ page, errorLog }) => {
    await page.goto("/")
    await page.getByRole("link", { name: "Ver la predicción en Ranking" }).click()
    await expect(page).toHaveURL(/\/ranking#prediccion$/)
    await expect(page.locator("#prediccion")).toBeVisible()
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
