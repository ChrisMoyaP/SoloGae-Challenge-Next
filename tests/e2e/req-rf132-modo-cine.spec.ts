import type { Page } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { liveStreamsMock } from "./fixtures/mock-data"

/**
 * RF-132 — Botón «Modo Cine» del módulo de streams de Inicio. El reproductor de Twitch se sustituye
 * por una página local (sin llamadas reales). Desde el ciclo 8 abre la página Multistream.
 */
async function stubTwitchPlayer(page: Page) {
  const loads: string[] = []
  // Script del reproductor interactivo (Multistream): sin API disponible → se usa el iframe oficial (respaldo).
  await page.route("https://player.twitch.tv/js/embed/v1.js", (route) => route.fulfill({ contentType: "text/javascript", body: "/* sin Twitch.Player */" }))
  await page.route("https://player.twitch.tv/?**", (route) => {
    loads.push(route.request().url())
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body style="margin:0;display:grid;place-items:center;height:100vh;background:#18181b;color:#efeff1;font:600 18px system-ui">Reproductor de Twitch simulado</body></html>`,
    })
  })
  return loads
}

const hero = (page: Page) => page.getByTestId("home-streams")
const cinemaBtn = (page: Page) => page.getByRole("link", { name: /modo cine/i })
const normalBtn = (page: Page) => page.getByRole("button", { name: /modo normal/i })

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

test.describe("REQ-RF-132 Modo Cine", () => {
  // Ciclo 8: «Modo Cine» ya no amplía el reproductor en Inicio; abre la página Multistream con el
  // stream que se estaba viendo como principal (regla reemplazada; ver req-c8-multistream.spec.ts).
  for (const n of [1, 3]) {
    test(`con ${n} stream(s): abre Multistream con el stream visto como principal`, async ({ page, mockApi, evidence, errorLog }) => {
      mockApi("/api/twitch/live", liveStreamsMock(n))
      await stubTwitchPlayer(page)
      await page.goto("/")
      await expect(hero(page)).toHaveAttribute("data-state", "live")
      await expect(cinemaBtn(page)).toBeVisible()
      await expect(normalBtn(page)).toHaveCount(0)
      await cinemaBtn(page).click()
      await expect(page).toHaveURL(/\/multistream\?principal=twitch%3Amock_canal_1$/)
      await expect(page.getByTestId("multistream")).toHaveAttribute("data-count", String(Math.min(n, 4)))
      await noOverflow(page)
      await evidence(`modo-cine-multistream-${n}`)
      expect(relevantErrors(errorLog)).toEqual([])
    })
  }

  test("el botón 'Modo Cine' no tapa el reproductor en modo normal", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", liveStreamsMock(3))
    await stubTwitchPlayer(page)
    await page.goto("/")
    const btn = await cinemaBtn(page).boundingBox()
    const player = await page.locator(".hs-player").boundingBox()
    const overlaps = btn!.x < player!.x + player!.width && btn!.x + btn!.width > player!.x && btn!.y < player!.y + player!.height && btn!.y + btn!.height > player!.y
    expect(overlaps).toBe(false)
    await evidence("modo-normal-boton")
  })

  test("se activa con el teclado", async ({ page, mockApi }) => {
    mockApi("/api/twitch/live", liveStreamsMock(2))
    await stubTwitchPlayer(page)
    await page.goto("/")
    await cinemaBtn(page).focus()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/multistream/)
  })

  test("sin streams no hay botón", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", { ...liveStreamsMock(1), streamers: [] })
    await page.goto("/")
    await expect(hero(page)).toHaveAttribute("data-state", "empty")
    await expect(cinemaBtn(page)).toHaveCount(0)
    await evidence("modo-cine-sin-streams")
  })

  test("en el estado de error no hay botones de modo", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", { status: "error", checkedAt: 0, streamers: [] })
    await page.goto("/")
    await expect(hero(page)).toHaveAttribute("data-state", "error")
    await expect(cinemaBtn(page)).toHaveCount(0)
    await expect(normalBtn(page)).toHaveCount(0)
    await evidence("modo-cine-error")
  })
})
