import type { Page } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { leaderboard, liveStreamsMock } from "./fixtures/mock-data"

/** Ciclo 9 — Inicio como dashboard: Ranking + Streams, Últimas partidas + Destacados, tarjetas compactas. */
async function stubTwitchPlayer(page: Page) {
  await page.route("https://player.twitch.tv/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body style=\"margin:0;background:#18181b\"></body></html>" }),
  )
}

async function box(page: Page, testId: string) {
  const b = await page.getByTestId(testId).boundingBox()
  expect(b, testId).not.toBeNull()
  return b!
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

test.describe("REQ-RF-C9-08 Inicio como dashboard competitivo", () => {
  test("distribución por filas, estado vacío compacto y orden móvil", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/twitch/live", { status: "ok", checkedAt: new Date().toISOString(), streamers: [] })
    await page.goto("/")
    await expect(page.getByTestId("home-streams")).toHaveAttribute("data-state", "empty")
    await expect(page.getByTestId("home-live-pill")).toHaveText(/Sin directos/)
    await expect(page.getByTestId("home-streams-expand")).toHaveCount(0)
    // Top 5 (los mocks tienen 5 participantes) con acceso al ranking completo.
    await expect(page.getByTestId("home-ranking").locator("tbody tr")).toHaveCount(5)
    await expect(page.getByTestId("home-ranking").getByRole("link", { name: "Ver ranking →" })).toHaveAttribute("href", "/ranking")

    const ranking = await box(page, "home-ranking")
    const streams = await box(page, "home-streams-card")
    const recent = await box(page, "home-recent")
    const featured = await box(page, "home-featured")
    const period = await box(page, "home-period")

    if (test.info().project.name === "desktop") {
      // Fila 1: ranking a la izquierda (~55 %) y streams a la derecha (~45 %), misma fila.
      expect(Math.abs(ranking.y - streams.y)).toBeLessThanOrEqual(2)
      expect(streams.x).toBeGreaterThan(ranking.x + ranking.width - 1)
      const ratio = ranking.width / (ranking.width + streams.width)
      expect(ratio).toBeGreaterThan(0.52)
      expect(ratio).toBeLessThan(0.58)
      // Estado vacío compacto: no más alto que el ranking.
      expect(streams.height).toBeLessThanOrEqual(ranking.height + 2)
      // Fila 2 debajo, en dos columnas.
      expect(recent.y).toBeGreaterThan(ranking.y + ranking.height - 1)
      expect(Math.abs(recent.y - featured.y)).toBeLessThanOrEqual(2)
      // Fila 3: tres tarjetas de igual ancho, en orden Pozo · Periodo · Predicción.
      const cards = page.locator(".sg-home-bottom > .sg-summary-card")
      await expect(cards).toHaveCount(3)
      const widths = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(2)
      await expect(cards.locator(".sg-summary-heading").first()).toHaveText("Pozo del torneo")
      expect(period.y).toBeGreaterThan(recent.y)
    } else {
      // Móvil: Ranking → Streams → Últimas partidas → Destacados → tarjetas.
      const ys = [ranking.y, streams.y, recent.y, featured.y, period.y]
      expect([...ys].sort((a, b) => a - b)).toEqual(ys)
      expect(streams.height).toBeLessThan(400)
      await expect(page.locator(".sg-mobile-tabbar")).toBeVisible()
    }
    await noHorizontalOverflow(page)
    await evidence("inicio-dashboard-sin-directos")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("con transmisiones y más participantes: Top 8 de igual alto que los directos; Top 5 en móvil", async ({ page, mockApi, evidence, errorLog }) => {
    const many = Array.from({ length: 12 }, (_, i) => {
      const r = leaderboard[i % leaderboard.length]
      return { ...r, base: { ...r.base, alias: `Jugador ${i + 1}`, gameName: `Jugador${i + 1}` } }
    })
    mockApi("/api/leaderboard", many)
    mockApi("/api/twitch/live", liveStreamsMock(3))
    await stubTwitchPlayer(page)
    await page.goto("/")
    await expect(page.getByTestId("home-streams")).toHaveAttribute("data-state", "live")
    const desktop = test.info().project.name === "desktop"
    await expect(page.getByTestId("home-ranking").locator("tbody tr:visible")).toHaveCount(desktop ? 8 : 5)
    await expect(page.getByTestId("home-ranking-top").locator("span:visible")).toHaveText(desktop ? "Top 8" : "Top 5")
    if (desktop) {
      for (const width of [1440, 1100]) {
        await page.setViewportSize({ width, height: 900 })
        const ranking = await box(page, "home-ranking")
        const streams = await box(page, "home-streams-card")
        expect(Math.abs(ranking.height - streams.height)).toBeLessThanOrEqual(2)
        // El ranking no estira el panel de transmisiones: su contenido llega hasta abajo.
        const hs = await box(page, "home-streams")
        expect(streams.y + streams.height - (hs.y + hs.height)).toBeLessThan(30)
      }
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    await noHorizontalOverflow(page)
    await evidence("inicio-dashboard-top8")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("con transmisiones: reproductor 16:9 y expandir al ancho completo y volver", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/twitch/live", liveStreamsMock(3))
    mockApi("/api/leaderboard", leaderboard.slice(0, 4)) // menos de 5: el ranking igual llena el alto de las transmisiones
    await stubTwitchPlayer(page)
    await page.goto("/")
    await expect(page.getByTestId("home-streams")).toHaveAttribute("data-state", "live")
    await expect(page.getByTestId("home-live-pill")).toHaveText(/En directo · 3/)
    await expect(page.getByRole("navigation", { name: "Participantes en directo" }).getByRole("button")).toHaveCount(3)
    await expect(page.getByTestId("hs-cinema-mode")).toBeVisible()

    const ratioOf = async () => {
      const p = (await page.locator(".hs-player").boundingBox())!
      return p.width / p.height
    }
    expect(Math.abs((await ratioOf()) - 16 / 9)).toBeLessThan(0.03)
    // El botón Modo Cine no tapa el reproductor.
    const btn = (await page.getByTestId("hs-cinema-mode").boundingBox())!
    const player = (await page.locator(".hs-player").boundingBox())!
    expect(btn.y + btn.height <= player.y || btn.x >= player.x + player.width || btn.y >= player.y + player.height).toBe(true)
    await noHorizontalOverflow(page)
    await evidence("inicio-dashboard-con-directos")

    if (test.info().project.name === "desktop") {
      const normal = await box(page, "home-streams-card")
      const beside = await box(page, "home-ranking")
      expect(Math.abs(beside.y - normal.y) + Math.abs(beside.height - normal.height)).toBeLessThanOrEqual(2)
      const lastRow = (await page.getByTestId("home-ranking").locator("tbody tr").last().boundingBox())!
      expect(beside.y + beside.height - (lastRow.y + lastRow.height)).toBeLessThan(40) // sin hueco bajo la última fila
      await page.getByTestId("home-streams-expand").click()
      await expect(page.getByTestId("home-streams-expand")).toHaveAttribute("aria-pressed", "true")
      const expanded = await box(page, "home-streams-card")
      const ranking = await box(page, "home-ranking")
      expect(expanded.width).toBeGreaterThan(normal.width * 1.8)
      expect(ranking.y).toBeGreaterThan(expanded.y + expanded.height - 1) // ranking debajo
      expect(Math.abs((await ratioOf()) - 16 / 9)).toBeLessThan(0.03)
      await expect(page.locator("iframe")).toHaveCount(1) // mismo reproductor, sin duplicar
      await evidence("inicio-dashboard-streams-expandido")

      await page.getByTestId("home-streams-expand").click()
      await expect(page.getByTestId("home-streams-expand")).toHaveAttribute("aria-pressed", "false")
      const back = await box(page, "home-streams-card")
      expect(Math.abs(back.width - normal.width)).toBeLessThanOrEqual(2)
    } else {
      await expect(page.getByTestId("home-streams-expand")).toBeHidden() // en móvil ya ocupa todo el ancho
    }
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
