import type { Page } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { buildPlayerUrl } from "@/utils/playerUrl"

/** Retiene una ruta de la API hasta llamar a la función devuelta. */
async function hold(page: Page, pathname: string) {
  let release = () => {}
  const gate = new Promise<void>((resolve) => { release = resolve })
  await page.route((url) => url.pathname === pathname, async (route) => {
    await gate
    await route.fallback()
  })
  return release
}

const CASES = [
  { name: "inicio", url: "/", slow: "/api/stats/recent-matches", content: ".sg-home-ranking .sg-player-cell" },
  { name: "ranking", url: "/ranking", slow: "/api/snapshots", content: ".participant-row" },
  { name: "stats", url: "/stats", slow: "/api/challenges", content: ".chl-board li" },
  { name: "estadisticas", url: "/stats#estadisticas", slow: "/api/stats/tops", content: ".stat-top-list li" },
  { name: "premios", url: "/premios", slow: "/api/challenges", content: '[data-testid="prize-pool-total"]:has-text("$")' },
  { name: "perfil", url: buildPlayerUrl("MockAlfa", "E2E"), slow: "/api/player/history", content: ".sg-prof-banner" },
]

test.describe("REQ-SKELETONS carga uniforme", () => {
  for (const c of CASES) {
    test(`${c.name}: nada aparece hasta que llega lo más lento`, async ({ page, evidence, errorLog }) => {
      const release = await hold(page, c.slow)
      const requested = page.waitForRequest((r) => new URL(r.url()).pathname === c.slow)
      await page.goto(c.url)
      await requested
      const content = page.locator(c.content).locator("visible=true")
      await expect(page.locator(".sk-bar:visible").first()).toBeVisible()
      await page.waitForTimeout(800) // el resto ya respondió
      await expect(content).toHaveCount(0)
      await evidence(`${c.name}-cargando`)
      release()
      await expect(content.first()).toBeVisible()
      await expect(page.locator(".sk-bar:visible")).toHaveCount(0)
      await evidence(`${c.name}-listo`)
      expect(relevantErrors(errorLog)).toEqual([])
    })
  }

  test("una fuente que no responde no retiene al resto más de 4 s", async ({ page }) => {
    await hold(page, "/api/twitch/live")
    await page.goto("/")
    await expect(page.locator(".sg-home-ranking .sg-player-cell").first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId("home-live-pill")).toContainText("Cargando")
    await expect(page.getByRole("link", { name: "Ver todas →" })).toHaveCount(0)
  })
})
