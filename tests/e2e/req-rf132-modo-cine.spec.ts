import type { Page } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { liveStreamsMock } from "./fixtures/mock-data"

/**
 * RF-132 — Modo Cine en el módulo de Twitch de Inicio. El reproductor de Twitch se sustituye por
 * una página local (sin llamadas reales). Se verifica que el MISMO iframe se conserva (no se
 * vuelve a montar ni recarga) y que no hay consultas adicionales a /api/twitch/live.
 */
async function stubTwitchPlayer(page: Page) {
  const loads: string[] = []
  await page.route("https://player.twitch.tv/**", (route) => {
    loads.push(route.request().url())
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body style="margin:0;display:grid;place-items:center;height:100vh;background:#18181b;color:#efeff1;font:600 18px system-ui">Reproductor de Twitch simulado</body></html>`,
    })
  })
  return loads
}

const hero = (page: Page) => page.getByTestId("home-streams")
const cinemaBtn = (page: Page) => page.getByRole("button", { name: /modo cine/i })
const normalBtn = (page: Page) => page.getByRole("button", { name: /modo normal/i })

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

test.describe("REQ-RF-132 Modo Cine", () => {
  for (const n of [1, 2, 3, 6]) {
    test(`con ${n} stream(s): activa y desactiva sin volver a montar el reproductor`, async ({ page, mockApi, evidence, errorLog }) => {
      mockApi("/api/twitch/live", liveStreamsMock(n))
      const loads = await stubTwitchPlayer(page)
      let liveCalls = 0
      page.on("request", (r) => { if (r.url().includes("/api/twitch/live")) liveCalls++ })
      await page.goto("/")
      await expect(hero(page)).toHaveAttribute("data-state", "live")
      await expect(hero(page)).toHaveAttribute("data-mode", "normal")
      await expect(cinemaBtn(page)).toBeVisible()
      await expect(normalBtn(page)).toHaveCount(0)
      await expect.poll(() => loads.length).toBe(1)

      // Marca en el elemento iframe: desaparecería si se volviera a montar.
      await page.locator("iframe").evaluate((el) => el.setAttribute("data-marca", "original"))
      const callsBefore = liveCalls

      await cinemaBtn(page).click()
      await expect(hero(page)).toHaveAttribute("data-mode", "cinema")
      await expect(normalBtn(page)).toBeFocused() // el foco pasa al botón opuesto
      await expect(cinemaBtn(page)).toHaveCount(0)
      await expect(page.locator("iframe")).toHaveCount(1)
      await expect(page.locator("iframe")).toHaveAttribute("data-marca", "original")

      // Reproductor a ancho completo y 16:9; lista e información debajo.
      const player = await page.locator(".hs-player").boundingBox()
      const box = await hero(page).boundingBox()
      const list = await page.locator(".hs-list").boundingBox()
      const info = await page.locator(".hs-info").boundingBox()
      expect(player && box).toBeTruthy()
      expect(Math.abs(player!.width - box!.width)).toBeLessThanOrEqual(2)
      expect(Math.abs(player!.width / player!.height - 16 / 9)).toBeLessThan(0.03)
      expect(list!.y).toBeGreaterThanOrEqual(player!.y + player!.height - 1)
      expect(info!.y).toBeGreaterThanOrEqual(player!.y + player!.height - 1)
      // "Modo Normal" abajo a la derecha del módulo.
      const nb = await normalBtn(page).boundingBox()
      expect(nb!.x + nb!.width).toBeGreaterThan(box!.x + box!.width - 4)
      expect(nb!.y).toBeGreaterThan(player!.y + player!.height)
      await noOverflow(page)
      await evidence(`modo-cine-${n}`)

      await normalBtn(page).click()
      await expect(hero(page)).toHaveAttribute("data-mode", "normal")
      await expect(cinemaBtn(page)).toBeFocused()
      await expect(page.locator("iframe")).toHaveAttribute("data-marca", "original")
      // Sin recargas del reproductor ni consultas extra a Twitch por cambiar de modo.
      expect(loads).toHaveLength(1)
      expect(liveCalls).toBe(callsBefore)
      await noOverflow(page)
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
    await expect(hero(page)).toHaveAttribute("data-mode", "cinema")
    await page.keyboard.press("Enter")
    await expect(hero(page)).toHaveAttribute("data-mode", "normal")
  })

  test("si termina el último stream vuelve al modo normal; sin streams no hay botones", async ({ page, mockApi, evidence, errorLog }) => {
    await page.clock.install()
    mockApi("/api/twitch/live", liveStreamsMock(1))
    await stubTwitchPlayer(page)
    await page.goto("/")
    await cinemaBtn(page).click()
    await expect(hero(page)).toHaveAttribute("data-mode", "cinema")
    mockApi("/api/twitch/live", { ...liveStreamsMock(1), streamers: [] })
    await page.clock.runFor(95_000)
    await expect(hero(page)).toHaveAttribute("data-state", "empty")
    await expect(cinemaBtn(page)).toHaveCount(0)
    await expect(normalBtn(page)).toHaveCount(0)
    // Si vuelve un stream, aparece en modo normal.
    mockApi("/api/twitch/live", liveStreamsMock(2))
    await page.clock.runFor(95_000)
    await expect(hero(page)).toHaveAttribute("data-state", "live")
    await expect(hero(page)).toHaveAttribute("data-mode", "normal")
    await evidence("modo-cine-fin-stream")
    expect(relevantErrors(errorLog)).toEqual([])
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
