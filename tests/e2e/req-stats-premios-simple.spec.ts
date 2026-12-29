import { test, expect, relevantErrors } from "./fixtures/test"
import { coincidencias } from "./fixtures/mock-data"

const recentMatches = Array.from({ length: 10 }, (_, i) => ({
  matchId: `LA2_${i}`, gameStartTimestamp: Date.parse("2026-11-29T12:00:00-03:00") - i * 3_600_000, duration: 1500 + i, sameTeam: true,
  // La primera página es más alta que la última: el paginador no debe moverse.
  players: ["MockAlfa", "MockBeta", "MockGamma"].slice(0, i < 3 ? 3 : 2).map((alias) => ({ alias, championName: `Campeon${i}`, kills: i, deaths: 1, assists: 2, win: true, teamId: 100 })),
}))

test.describe("REQ-STATS-PREMIOS pestañas y paginación", () => {
  test("Stats: dos pestañas y listas paginadas que no mueven la pantalla", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/estadisticas/coincidencias", { ...coincidencias, recentMatches })
    await page.goto("/stats")
    const board = page.locator('[data-category="champion"]')
    await expect(board.locator(".chl-board li:visible")).toHaveCount(3)
    await board.getByRole("button", { name: "Página siguiente" }).click()
    await expect(board.locator(".chl-board li:visible").first().locator(".chl-pos")).toHaveText("4")
    await expect(page.getByRole("heading", { name: "Tops" })).toBeHidden()

    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    await expect(page).toHaveURL(/#estadisticas$/)
    await page.reload()
    await expect(page.getByRole("heading", { name: "Tops" })).toBeVisible()
    await expect(board).toBeHidden()

    const pages = page.getByTestId("coincidencias-pages")
    const cards = page.locator(".recent-match-card:visible")
    await expect(cards).toHaveCount(3)
    await pages.evaluate((e) => e.scrollIntoView({ block: "center" }))
    const place = async () => ({ y: (await pages.boundingBox())!.y, scroll: await page.evaluate(() => window.scrollY) })
    const before = await place()
    await pages.getByRole("button", { name: "Página 4" }).click()
    await expect(cards).toHaveCount(1)
    await expect(cards).toContainText("Campeon9")
    expect(await place()).toEqual(before)
    await expect(pages.getByRole("button", { name: "Siguiente →" })).toBeDisabled()
    await evidence("stats-estadisticas")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("Premios: una tabla, el requisito común una vez y las reglas plegadas", async ({ page, evidence, errorLog }) => {
    await page.goto("/premios")
    await expect(page.locator("[data-category-row]")).toHaveCount(6)
    await expect(page.locator('[data-category-row="constant"]')).toContainText("Más días jugando al menos 3 partidas.")
    await expect(page.getByText(/No estar retirado ni descalificado/)).toHaveCount(1)
    const detail = page.locator('[data-rules="categories"]')
    await expect(detail.locator("article").first()).toBeHidden()
    await detail.locator("summary").click()
    await expect(detail.locator('[data-condition="kda"]')).toContainText("Al menos 100 partidas válidas.")
    await evidence("premios-simple")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
