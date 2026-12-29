import { test, expect, relevantErrors } from "./fixtures/test"
import { liveGameMock } from "./fixtures/mock-data"

const stream = { status: "ok", checkedAt: 0, streamers: [{ key: "kick:beta", platform: "kick", username: "beta", channelUrl: "https://kick.com/beta", videoId: null, alias: "MockBeta", gameName: "MockBeta", tagLine: "E2E", thumbnailUrl: "", title: "", viewers: 10, startedAt: null, avatarUrl: null }] }

test.describe("REQ-RF-C10-05 Partidas en curso", () => {
  test("rota sin pedir datos, controles manuales y dos participantes en un enfrentamiento", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/riot/live-games", { games: [liveGameMock(1, { 2: "MockAlfa", 8: "MockBeta" }, 23 * 60_000), liveGameMock(2, { 5: "MockDelta" }, 4 * 60_000, "NA1")] })
    mockApi("/api/twitch/live", stream)
    let requests = 0
    page.on("request", (r) => { if (r.url().includes("/api/riot/live-games")) requests++ })
    await page.goto("/")
    const card = page.getByTestId("home-live-matches")
    const match = page.getByTestId("live-match")
    await card.scrollIntoViewIfNeeded()
    await expect(match).toHaveAttribute("aria-label", "Partida de MockAlfa y MockBeta")
    await expect(match.locator("[data-tracked]")).toHaveCount(2)
    await expect(match.locator(".lm-champ")).toHaveCount(10)
    await expect(match.getByRole("link", { name: /MockBeta en directo en Kick/ })).toHaveAttribute("href", "https://kick.com/beta")
    const blue = (await match.getByRole("list", { name: "Equipo azul" }).boundingBox())!
    const red = (await match.getByRole("list", { name: "Equipo rojo" }).boundingBox())!
    expect(blue.x + blue.width).toBeLessThan(red.x)
    expect(Math.abs(blue.width - red.width)).toBeLessThanOrEqual(2)
    await evidence("partidas-en-curso")
    const loaded = requests
    await expect(match).toHaveAttribute("aria-label", "Partida de MockDelta", { timeout: 7_000 })
    await expect(page.getByTestId("live-match-position")).toHaveText("2 / 2")
    expect(requests).toBe(loaded)
    await card.getByRole("button", { name: "Pausar rotación" }).click()
    await card.getByRole("button", { name: "Partida anterior" }).click()
    await expect(match).toHaveAttribute("aria-label", "Partida de MockAlfa y MockBeta")
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("sin partidas: estado vacío", async ({ page, evidence, errorLog }) => {
    await page.goto("/")
    await expect(page.getByTestId("home-live-matches")).toContainText("No hay partidas en curso")
    await expect(page.getByText("Jugadores destacados")).toHaveCount(0)
    await evidence("sin-partidas")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
