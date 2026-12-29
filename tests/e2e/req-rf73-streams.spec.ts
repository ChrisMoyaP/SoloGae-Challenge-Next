import type { Page } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { liveStreamsMock } from "./fixtures/mock-data"

/**
 * RF-73 / RF-74 — Transmisiones en el banner de Inicio.
 * El reproductor oficial (player.twitch.tv) se SUSTITUYE por una página local: las pruebas no
 * contactan Twitch. Se verifica la URL embebida (canal, muted, parent) en lugar del video real.
 */
async function stubTwitchPlayer(page: Page) {
  const requested: string[] = []
  await page.route("https://player.twitch.tv/**", (route) => {
    requested.push(route.request().url())
    const channel = new URL(route.request().url()).searchParams.get("channel") ?? ""
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;display:grid;place-items:center;height:100vh;background:#18181b;color:#efeff1;font:600 18px system-ui">Reproductor de Twitch simulado · ${channel}</body></html>`,
    })
  })
  return requested
}

const hero = (page: Page) => page.getByTestId("home-streams")

test.describe("REQ-RF-73 transmisiones en Inicio", () => {
  for (const n of [1, 2, 3, 6]) {
    test(`con ${n} participante(s) en directo`, async ({ page, mockApi, evidence, errorLog }) => {
      mockApi("/api/twitch/live", liveStreamsMock(n))
      const requested = await stubTwitchPlayer(page)
      await page.goto("/")
      await expect(hero(page)).toHaveAttribute("data-state", "live")
      await expect(hero(page)).toHaveAttribute("data-count", String(n))

      const frames = page.locator("iframe")
      await expect(frames).toHaveCount(1) // nunca más de un reproductor
      const src = new URL((await frames.first().getAttribute("src"))!)
      expect(src.origin).toBe("https://player.twitch.tv")
      expect(src.searchParams.get("channel")).toBe("mock_canal_1")
      expect(src.searchParams.get("muted")).toBe("true")
      expect(src.searchParams.getAll("parent")).toContain("127.0.0.1")

      const list = page.getByRole("navigation", { name: "Participantes en directo" })
      await expect(list.getByRole("button")).toHaveCount(n)
      await expect(list.getByRole("button").first()).toHaveAttribute("aria-pressed", "true")
      await expect(page.getByRole("complementary", { name: "Información del stream" })).toContainText("MockAlfa")
      await expect(page.getByRole("link", { name: "Ver perfil →" })).toHaveAttribute("href", /MockAlfa/)
      await expect.poll(() => requested.length).toBeGreaterThan(0)

      // Sin desbordamiento horizontal en ningún dispositivo.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow).toBeLessThanOrEqual(1)
      await hero(page).screenshot({ path: test.info().outputPath("hero.png") })
      await evidence(`inicio-streams-${n}`)
      expect(relevantErrors(errorLog)).toEqual([])
    })
  }

  test("cambiar de stream reemplaza el reproductor sin recargar la página", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/twitch/live", liveStreamsMock(3))
    await stubTwitchPlayer(page)
    await page.goto("/")
    await expect(hero(page)).toHaveAttribute("data-state", "live")
    // Marca en window: desaparecería si la página se recargara.
    await page.evaluate(() => Object.assign(window, { __sinRecarga: true }))
    const navigations: string[] = []
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) navigations.push(f.url()) })

    const list = page.getByRole("navigation", { name: "Participantes en directo" })
    await list.getByRole("button", { name: /MockGamma/ }).click()
    await expect(page.locator("iframe")).toHaveAttribute("src", /channel=mock_canal_3/)
    await expect(page.locator("iframe")).toHaveCount(1)
    await expect(list.getByRole("button", { name: /MockGamma/ })).toHaveAttribute("aria-pressed", "true")
    await expect(page.getByRole("complementary", { name: "Información del stream" })).toContainText("MockGamma")
    expect(await page.evaluate(() => (window as unknown as { __sinRecarga?: boolean }).__sinRecarga)).toBe(true)
    expect(navigations).toEqual([])
    await evidence("inicio-streams-cambio")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("la lista se actualiza por consulta periódica sin recargar (stream que termina)", async ({ page, mockApi, evidence, errorLog }) => {
    await page.clock.install()
    mockApi("/api/twitch/live", liveStreamsMock(3))
    await stubTwitchPlayer(page)
    await page.goto("/")
    await expect(hero(page)).toHaveAttribute("data-count", "3")
    // El primer canal termina su transmisión: la siguiente consulta (≈90 s) devuelve 2.
    mockApi("/api/twitch/live", { ...liveStreamsMock(3), streamers: liveStreamsMock(3).streamers.slice(1) })
    await page.clock.runFor(95_000)
    await expect(hero(page)).toHaveAttribute("data-count", "2")
    await expect(page.locator("iframe")).toHaveAttribute("src", /channel=mock_canal_2/)
    await evidence("inicio-streams-actualizado")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-74 estado sin transmisiones", () => {
  test("televisor durmiendo con los textos exactos", async ({ page, evidence, errorLog }) => {
    await page.goto("/")
    await expect(hero(page)).toHaveAttribute("data-state", "empty")
    await expect(hero(page).getByRole("heading", { name: "No hay participantes en directo" })).toBeVisible()
    await expect(hero(page)).toContainText("Cuando un participante comience a transmitir, podrás ver su stream aquí.")
    await expect(hero(page).getByRole("img", { name: "Televisor durmiendo" })).toBeVisible()
    await expect(page.locator("iframe")).toHaveCount(0)
    const z = hero(page).locator(".hs-z").first()
    expect(await z.evaluate((el) => getComputedStyle(el).animationName)).toBe("hs-zzz")
    await evidence("inicio-sin-streams")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("respeta prefers-reduced-motion (sin animación de las Z)", async ({ page, evidence }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto("/")
    const z = hero(page).locator(".hs-z").first()
    await expect(z).toBeVisible()
    expect(await z.evaluate((el) => getComputedStyle(el).animationName)).toBe("none")
    await evidence("inicio-sin-streams-movimiento-reducido")
  })

  test("si no se puede comprobar Twitch muestra el error (distinto de 'sin directos')", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/twitch/live", { status: "error", checkedAt: 0, streamers: [] })
    await page.goto("/")
    await expect(hero(page)).toHaveAttribute("data-state", "error")
    await expect(hero(page)).toContainText("No se pudo comprobar el estado de los streams.")
    await expect(hero(page)).not.toContainText("No hay participantes en directo")
    await evidence("inicio-streams-error")
    expect(errorLog.pageErrors).toEqual([])
  })
})
