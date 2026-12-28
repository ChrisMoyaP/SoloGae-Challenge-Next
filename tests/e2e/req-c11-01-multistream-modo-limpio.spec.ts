import type { Page } from "@playwright/test"
import { test, expect } from "./fixtures/test"
import type { LiveStream } from "../../src/types/TwitchLive"

/**
 * Ciclo 11 (RF-C11-01) — Modo limpio de Multistream: oculta las barras de los reproductores para no tapar
 * el marcador de la partida. Los reproductores se sustituyen por páginas locales.
 */
const stream = (i: number): LiveStream => ({
  key: `kick:limpio_${i}`, platform: "kick", username: `limpio_${i}`, channelUrl: `https://kick.com/limpio_${i}`, videoId: null,
  alias: `Limpio ${i}`, gameName: `Limpio${i}`, tagLine: "E2E", thumbnailUrl: "", title: "Prueba", viewers: 100, startedAt: null, avatarUrl: null,
})

const PLAYER = `<!doctype html><body style="margin:0;height:100vh;background:#25405a;color:#fff;font:700 14px system-ui">
<div style="display:flex;justify-content:space-between;padding:4px 8px;background:#000"><span>12 vs 9</span><span>4/1/7</span><span>18:42</span></div>`

async function open(page: Page, mockApi: (p: string, b: unknown) => void, n = 3) {
  const loads: string[] = []
  mockApi("/api/twitch/live", { status: "ok", checkedAt: 0, streamers: Array.from({ length: n }, (_, i) => stream(i + 1)) })
  await page.route("https://player.kick.com/**", (route) => {
    loads.push(route.request().url())
    return route.fulfill({ contentType: "text/html", body: PLAYER })
  })
  await page.goto("/multistream")
  await expect(page.locator(".ms-cell")).toHaveCount(n)
  await expect.poll(() => loads.length).toBe(n)
  return loads
}

const bars = (page: Page) => page.locator(".ms-tile-bar")
const toggle = (page: Page) => page.getByTestId("ms-clean")
const opacities = (page: Page) => bars(page).evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)))
const expectOpacity = (page: Page, expected: number[]) => expect.poll(() => opacities(page)).toEqual(expected)
const sizes = (page: Page) => page.locator(".ms-iframe").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }))
const settle = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"))

test.describe("REQ-RF-C11-01 Multistream: modo limpio", () => {
  test("oculta todas las barras sin redimensionar ni recargar, en las tres distribuciones, y se recuerda", async ({ page, mockApi, evidence }) => {
    const loads = await open(page, mockApi)
    await page.locator(".ms-iframe").evaluateAll((els) => els.forEach((el) => el.setAttribute("data-marca", "1")))
    for (const l of ["grid", "bottom", "side"]) {
      await page.getByTestId(`ms-layout-${l}`).click()
      await settle(page)
      await expectOpacity(page, [1, 1, 1])
      const before = await sizes(page)
      await toggle(page).click()
      await expect(toggle(page)).toHaveAttribute("aria-pressed", "true")
      await expectOpacity(page, [0, 0, 0])
      expect(await sizes(page)).toEqual(before)
      await evidence(`limpio-${l}`)
      await toggle(page).click()
      await expectOpacity(page, [1, 1, 1])
      expect(await sizes(page)).toEqual(before)
    }
    await expect(page.locator(".ms-iframe[data-marca='1']")).toHaveCount(3)
    expect(loads).toHaveLength(3)

    // Con la barra oculta, el marcador recibe los clics: nada de la página queda encima (salvo la franja del borde).
    await toggle(page).click()
    await expectOpacity(page, [0, 0, 0])
    const top = await page.locator(".ms-iframe").first().evaluate((el) => {
      const r = el.getBoundingClientRect()
      return document.elementFromPoint(r.x + r.width / 2, r.y + 26) === el
    })
    expect(top).toBe(true)

    await page.reload()
    await expect(toggle(page)).toHaveAttribute("aria-pressed", "true")
    await expectOpacity(page, [0, 0, 0]) // se muestran unos segundos y se ocultan solas
  })

  test("el cursor en el borde superior recupera solo esa barra; se oculta a los 3 s, también con el cursor quieto", async ({ page, mockApi }) => {
    test.skip(test.info().project.name !== "desktop", "Cursor: solo escritorio")
    await open(page, mockApi)
    await toggle(page).click()
    await expectOpacity(page, [0, 0, 0])
    const box = (await page.locator(".ms-frame").first().boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await expectOpacity(page, [0, 0, 0])
    await page.mouse.move(box.x + box.width / 2, box.y + 5, { steps: 4 })
    await expectOpacity(page, [1, 0, 0])
    await page.waitForTimeout(2000)
    expect(await opacities(page)).toEqual([1, 0, 0])
    await expectOpacity(page, [0, 0, 0])
    await page.waitForTimeout(1500) // no reaparece sin mover el cursor
    expect(await opacities(page)).toEqual([0, 0, 0])

    // Las acciones siguen disponibles en la barra recuperada.
    const second = (await page.locator(".ms-frame").nth(1).boundingBox())!
    await page.mouse.move(second.x + second.width / 2, second.y + 5, { steps: 4 })
    await page.getByRole("button", { name: "Hacer principal a Limpio 2" }).click()
    await expect(page.locator(".ms-cell[data-key='kick:limpio_2']")).toHaveAttribute("data-primary", "true")
  })

  test("teclado: una tecla recupera las barras y la que tiene el foco no se oculta", async ({ page, mockApi }) => {
    test.skip(test.info().project.name !== "desktop", "Teclado: solo escritorio")
    await open(page, mockApi)
    await toggle(page).click()
    await expectOpacity(page, [0, 0, 0])
    await page.keyboard.press("Shift")
    await expectOpacity(page, [1, 1, 1])
    await expectOpacity(page, [0, 0, 0])
    const close = page.getByRole("button", { name: "Quitar a Limpio 1" })
    await page.keyboard.press("Tab")
    await close.focus()
    await expectOpacity(page, [1, 0, 0])
    await page.keyboard.press("Enter")
    await expect(page.locator(".ms-cell")).toHaveCount(2)
  })

  test("pantalla completa: el control global sigue disponible y no cambia el tamaño", async ({ page, mockApi, evidence }) => {
    test.skip(test.info().project.name !== "desktop", "Pantalla completa: solo escritorio")
    await open(page, mockApi)
    await page.getByTestId("ms-fullscreen").click()
    await expect(page.getByTestId("ms-fullscreen")).toHaveAttribute("aria-pressed", "true")
    await page.waitForTimeout(400)
    await settle(page)
    const before = await sizes(page)
    await toggle(page).click()
    await expectOpacity(page, [0, 0, 0])
    expect(await sizes(page)).toEqual(before)
    await evidence("limpio-pantalla-completa")
  })

  test("táctil: tocar el borde superior recupera la barra sin pulsar sus botones", async ({ page, mockApi, evidence }) => {
    test.skip(test.info().project.name !== "mobile", "Toque: solo móvil")
    await open(page, mockApi)
    await toggle(page).click()
    await expectOpacity(page, [0, 0, 0])
    await evidence("limpio-movil")
    const box = (await page.locator(".ms-frame").first().boundingBox())!
    await page.touchscreen.tap(box.x + box.width - 20, box.y + 10) // justo donde aparece «Quitar»
    await expectOpacity(page, [1, 0, 0])
    await expect(page.locator(".ms-cell")).toHaveCount(3)
    await page.getByRole("button", { name: "Quitar a Limpio 1" }).tap()
    await expect(page.locator(".ms-cell")).toHaveCount(2)
  })
})
