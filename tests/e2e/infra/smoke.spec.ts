import { test, expect, relevantErrors } from "../fixtures/test"
import { MOCK_ALIASES } from "../fixtures/mock-data"

/**
 * Pruebas de humo de la infraestructura E2E. No prueban funcionalidades nuevas:
 * verifican que el servidor de pruebas arranca, que los mocks se aplican, que las
 * páginas existentes renderizan en desktop y mobile, y que el entorno está aislado.
 */

test.describe("INFRA · páginas existentes con datos mock", () => {
  test("inicio renderiza con datos mock", async ({ page, evidence, errorLog }) => {
    await page.goto("/")
    await expect(page.locator("main.sg-home")).toBeVisible()
    await expect(page.getByText(MOCK_ALIASES[0]).first()).toBeVisible()
    await evidence("inicio")
    expect(relevantErrors(errorLog), "errores de página/consola").toEqual([])
  })

  test("ranking muestra los participantes mock", async ({ page, evidence, errorLog }) => {
    await page.goto("/ranking")
    for (const alias of MOCK_ALIASES.slice(0, 3)) {
      await expect(page.getByText(alias).first()).toBeVisible()
    }
    await evidence("ranking")
    expect(relevantErrors(errorLog), "errores de página/consola").toEqual([])
  })

  test("desafíos (stats) renderiza con datos mock", async ({ page, evidence, errorLog }) => {
    await page.goto("/stats")
    await expect(page.getByText(MOCK_ALIASES[0]).first()).toBeVisible()
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Tops" })).toBeVisible()
    await evidence("stats")
    expect(relevantErrors(errorLog), "errores de página/consola").toEqual([])
  })

  test("un fallo de API mockeado no rompe la página", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/leaderboard", { error: "fallo simulado" }, 500)
    await page.goto("/ranking")
    await expect(page.locator("body")).toBeVisible()
    await evidence("ranking-error-api")
    expect(errorLog.pageErrors, "excepciones no controladas").toEqual([])
  })
})

test.describe("INFRA · aislamiento", () => {
  test("el servidor de pruebas no alcanza la base de datos de producción", async ({ request }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Basta con verificarlo en un proyecto")
    test.skip(!!process.env.E2E_DATABASE_URL, "Con base exclusiva de pruebas el endpoint sí responde")
    // Llamada directa al servidor (sin mocks del navegador): debe fallar porque DATABASE_URL apunta a un host .invalid.
    const res = await request.get("/api/leaderboard")
    expect(res.status(), "el endpoint con DB debe fallar en el entorno aislado").toBeGreaterThanOrEqual(500)
  })

  test("las rutas /api sin mock se registran y no salen del navegador", async ({ page, errorLog }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Basta con verificarlo en un proyecto")
    await page.goto("/")
    const status = await page.evaluate(async () => (await fetch("/api/ruta-inexistente-e2e")).status)
    expect(status).toBe(501)
    expect(errorLog.unmockedApiCalls).toContain("GET /api/ruta-inexistente-e2e")
  })
})

/**
 * Plantilla para pruebas que requieren base de datos real. Se omiten salvo que exista
 * una base exclusiva de pruebas (E2E_DATABASE_URL). Ver docs/REGLAS_DESARROLLO.md.
 */
test.describe("INFRA · @db", () => {
  test("@db requiere base de datos exclusiva de pruebas", async () => {
    test.skip(!process.env.E2E_DATABASE_URL, "BLOQUEADO: sin base de datos exclusiva de pruebas (E2E_DATABASE_URL)")
    // Plantilla: las pruebas @db reales deben ser de solo lectura y NUNCA llamar a /api/setup (migraciones).
  })
})
