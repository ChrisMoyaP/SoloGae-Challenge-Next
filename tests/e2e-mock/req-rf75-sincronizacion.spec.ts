import { expect, open, test } from "./fixture"

/**
 * RF-75 — Estado de sincronización individual en el perfil (modo simulación).
 * Escenario "Última semana" (día 27): Umbral 100 sin éxito desde el día 25 (list_failed),
 * Recién Llegado sin cuenta identificada, Aurora Boreal al día.
 */
test.describe.configure({ mode: "serial" })

test.describe("REQ-RF-75 sincronización por participante", () => {
  test.beforeEach(async ({ sim }) => {
    await sim.reset()
    await sim.scenario("lastWeek")
  })

  test.afterEach(async ({ errorLog }) => {
    expect(errorLog.pageErrors, "errores de JavaScript en la página").toEqual([])
  })

  test("al día, desactualizado y sin cuenta identificada", async ({ page, evidence }) => {
    await open(page, "/player/AuroraBoreal~SIM")
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    const status = page.getByTestId("sync-status")
    await expect(status).toHaveAttribute("data-state", "ok")
    await expect(status).toHaveAttribute("data-source", "registro")
    await expect(status).toContainText("Última sincronización:")
    await expect(status).toContainText("(hora de Chile)")
    await expect(status).toContainText("Última partida registrada:")
    await evidence("01-al-dia")

    await open(page, "/player/Umbral100~SIM")
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    await expect(status).toHaveAttribute("data-state", "error")
    await expect(status).toContainText("Riot no entregó la lista de partidas")
    await expect(status).toContainText("Último intento:")
    await evidence("02-desactualizado")

    await open(page, "/player/RecienLlegado~SIM")
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    await expect(status).toHaveAttribute("data-state", "error")
    await expect(status).toContainText("sin éxito registrado")
    await expect(status).toContainText("No se pudo identificar la cuenta en Riot")
    await evidence("03-sin-cuenta")
  })
})
