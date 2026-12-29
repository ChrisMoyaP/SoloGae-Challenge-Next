import type { Page } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { leaderboard, liveGameMock, liveStreamsMock } from "./fixtures/mock-data"

/** Ciclo 9 — Inicio como dashboard: Ranking + Streams, Últimas partidas + Partidas en curso (sin tarjetas inferiores desde RF-04, ciclo 10). */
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

type Box = Awaited<ReturnType<typeof box>>
/** RF-08 (ciclo 10): 2 × 2 con igual ancho, igual alto, bordes alineados y separación de 16–20 px. */
function expectGrid(topLeft: Box, topRight: Box, bottomLeft: Box, bottomRight: Box) {
  for (const b of [topRight, bottomLeft, bottomRight]) {
    expect(Math.abs(b.width - topLeft.width)).toBeLessThanOrEqual(1)
    expect(Math.abs(b.height - topLeft.height)).toBeLessThanOrEqual(1)
  }
  expect(Math.abs(topLeft.y - topRight.y) + Math.abs(bottomLeft.y - bottomRight.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(topLeft.x - bottomLeft.x) + Math.abs(topRight.x - bottomRight.x)).toBeLessThanOrEqual(1)
  for (const gap of [topRight.x - topLeft.x - topLeft.width, bottomLeft.y - topLeft.y - topLeft.height]) {
    expect(gap).toBeGreaterThanOrEqual(16)
    expect(gap).toBeLessThanOrEqual(20)
  }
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
    const liveMatches = await box(page, "home-live-matches")
    await expect(page.locator(".sg-home-bottom")).toHaveCount(0)

    if (test.info().project.name === "desktop") {
      // RF-08 (ciclo 10): 2 × 2 de tarjetas idénticas (reemplaza el 55/45 del ciclo 9).
      expectGrid(ranking, streams, liveMatches, recent)
    } else {
      // Móvil: Ranking → Streams → Últimas partidas → Partidas en curso.
      const ys = [ranking.y, streams.y, recent.y, liveMatches.y]
      expect([...ys].sort((a, b) => a - b)).toEqual(ys)
      expect(streams.height).toBeLessThan(400)
      await expect(page.locator(".sg-mobile-tabbar")).toBeVisible()
    }
    await noHorizontalOverflow(page)
    await evidence("inicio-dashboard-sin-directos")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  // RF-08 (ciclo 10): siempre Top 5; reemplaza el Top 8 con directos del ciclo 9.
  test("RF-08: con directos, partidas y nombres largos, cuatro tarjetas iguales sin recortes a cualquier ancho", async ({ page, mockApi, errorLog }) => {
    const many = Array.from({ length: 12 }, (_, i) => {
      const r = leaderboard[i % leaderboard.length]
      return { ...r, base: { ...r.base, alias: i === 1 ? "InvocadorLargo16" : `Jugador ${i + 1}`, gameName: `Jugador${i + 1}` } }
    })
    mockApi("/api/leaderboard", many)
    mockApi("/api/twitch/live", liveStreamsMock(6))
    mockApi("/api/riot/live-games", { games: [liveGameMock(1, { 2: "Jugador 1", 8: "InvocadorLargo16" }, 60_000), liveGameMock(2, { 5: "Jugador 3" }, 30_000)] })
    await stubTwitchPlayer(page)
    await page.goto("/")
    await expect(page.getByTestId("home-streams")).toHaveAttribute("data-state", "live")
    await expect(page.getByTestId("live-match")).toBeVisible()
    await expect(page.getByTestId("home-ranking").locator("tbody tr")).toHaveCount(5)
    await expect(page.getByTestId("home-ranking-top")).toHaveText("Top 5")
    const project = test.info().project.name
    for (const width of project === "desktop" ? [2560, 1920, 1650, 1440, 1280, 1024, 901, 768] : [412, 360, 320]) {
      await page.setViewportSize({ width, height: 1000 })
      const [ranking, streams, recent, matches] = await Promise.all(["home-ranking", "home-streams-card", "home-recent", "home-live-matches"].map((id) => box(page, id)))
      if (width > 900) expectGrid(ranking, streams, matches, recent)
      else expect(new Set([ranking, streams, recent, matches].map((b) => Math.round(b.x))).size).toBe(1)
      const clipped = await page.evaluate(() => ["home-ranking", "home-streams-card", "home-recent", "home-live-matches"].filter((id) => {
        const card = document.querySelector(`[data-testid="${id}"]`)!
        const limit = card.getBoundingClientRect()
        return Array.from(card.querySelectorAll("*")).some((el) => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && !el.closest(".hs-list") && (r.right > limit.right + 1 || r.bottom > limit.bottom + 1)
        })
      }))
      expect(clipped, `${width}px`).toEqual([])
      const p = (await page.locator(".hs-player").boundingBox())!
      expect(Math.abs(p.width / p.height - 16 / 9), `${width}px`).toBeLessThan(0.03)
      // Participantes en directo: una fila bajo el reproductor que se desplaza hacia el lado.
      const list = await page.locator(".hs-list ul").evaluate((ul) => ({ top: ul.getBoundingClientRect().top, rows: new Set(Array.from(ul.children, (li) => Math.round(li.getBoundingClientRect().top))).size, sideways: ul.scrollWidth > ul.clientWidth, vertical: ul.scrollHeight - ul.clientHeight }))
      expect(list.top, `${width}px`).toBeGreaterThanOrEqual(p.y + p.height - (await page.evaluate(() => window.scrollY)) - 1)
      expect({ ...list, top: 0 }, `${width}px`).toEqual({ top: 0, rows: 1, sideways: true, vertical: 0 })
      await noHorizontalOverflow(page)
      await page.screenshot({ path: `evidencias/capturas/RF-C10-08/${project}/inicio-${width}.png`, fullPage: true })
    }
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
      // Marca en el propio iframe: si se recreara al cambiar de vista, se perdería.
      await page.locator("iframe").evaluate((el) => { (el as HTMLElement).dataset.marca = "original" })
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
      await expect(page.locator("iframe")).toHaveAttribute("data-marca", "original")
    } else {
      await expect(page.getByTestId("home-streams-expand")).toBeHidden() // en móvil ya ocupa todo el ancho
    }
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
