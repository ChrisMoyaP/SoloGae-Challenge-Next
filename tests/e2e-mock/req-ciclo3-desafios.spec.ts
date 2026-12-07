import { expect, open, test } from "./fixture"

/**
 * Tercer ciclo — RF-90…RF-96 y RF-92 sobre el modo simulación (lógica real, datos ficticios).
 * Corre en desktop y mobile (Pixel 7, táctil).
 */
test.describe.configure({ mode: "serial" })

test.describe("REQ-RF-90…96 tarjetas de premios", () => {
  test.beforeEach(async ({ sim }) => {
    await sim.reset()
  })

  test.afterEach(async ({ errorLog }) => {
    expect(errorLog.pageErrors, "errores de JavaScript en la página").toEqual([])
  })

  test("seis tarjetas homogéneas, descripciones breves e iconos sin superposición", async ({ page, sim }) => {
    await sim.scenario("middle")
    await open(page, "/stats")
    const cards = page.locator("[data-category]")
    await expect(cards).toHaveCount(6)
    await expect(page.locator('[data-category="kda"] .chl-card-desc')).toHaveText("Mayor KDA acumulado con más de 100 partidas.")
    await expect(page.locator('[data-category="perseverance"] .chl-card-desc')).toHaveText("Penúltimo lugar entre los participantes elegibles.")

    // RF-90: el icono tiene su propio espacio (no se cruza con el nombre ni con la métrica).
    const rows = page.locator('[data-category="specialist"] .chl-board li')
    await expect(rows.first()).toBeVisible()
    for (let i = 0; i < (await rows.count()); i++) {
      const row = rows.nth(i)
      const icon = await row.locator(".chl-icon").boundingBox()
      const who = await row.locator(".chl-who").boundingBox()
      const value = await row.locator(".chl-value").boundingBox()
      expect(icon && who && value).toBeTruthy()
      expect(icon!.x + icon!.width).toBeLessThanOrEqual(who!.x + 0.5)
      expect(who!.x + who!.width).toBeLessThanOrEqual(value!.x + 0.5)
      expect(Math.round(icon!.width)).toBe(Math.round(icon!.height))
    }
    await expect(rows.first().locator("img")).toHaveAttribute("alt", "Ahri")

    // RF-94: sin textos cortados con puntos suspensivos en las clasificaciones.
    const clipped = await page.locator(".chl-board .chl-alias, .chl-board .chl-meta span").evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
    )
    expect(clipped).toEqual([])

    // RF-93: en escritorio amplio, 3 columnas (dos filas de tres).
    const width = page.viewportSize()!.width
    const tops = new Set(await cards.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top))))
    if (width >= 1100) expect(tops.size).toBe(2)
  })

  test("tooltip de reglas: teclado/mouse en escritorio, toque en móvil, Escape y toque fuera lo cierran", async ({ page, sim, isMobile }) => {
    await sim.scenario("middle")
    await open(page, "/stats")
    const info = page.locator('[data-category="streak"]').getByRole("button", { name: "Reglas de Mejor Racha" })
    const tip = page.getByRole("tooltip")
    if (isMobile) {
      await info.tap()
      await expect(tip).toBeVisible()
      await expect(tip).toContainText("Segunda mejor racha")
      await page.locator(".stats-page-heading, h1").first().tap()
      await expect(tip).toHaveCount(0)
    } else {
      await info.hover()
      await expect(tip).toContainText("remakes no suman ni cortan")
      await page.mouse.move(5, 5)
      await expect(tip).toHaveCount(0)
      await info.focus()
      await expect(tip).toBeVisible()
      await expect(info).toHaveAttribute("aria-describedby", /.+/)
      await page.keyboard.press("Escape")
      await expect(tip).toHaveCount(0)
    }
    // Dentro de la ventana y sin desplazar las tarjetas.
    await info.click()
    const box = await tip.boundingBox()
    const vp = page.viewportSize()!
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width)
    // No queda tapado por la barra de pestañas móvil.
    const tabbar = page.locator(".sg-mobile-tabbar")
    if (await tabbar.isVisible()) expect(box!.y + box!.height).toBeLessThanOrEqual((await tabbar.boundingBox())!.y + 0.5)
  })

  test("Perseverancia por fase: pendiente, última semana provisional y resultado final", async ({ page, sim }) => {
    const card = page.locator('[data-category="perseverance"]')
    const state = card.getByTestId("perseverance-state")

    await sim.scenario("middle")
    await open(page, "/stats")
    await expect(state).toHaveAttribute("data-phase", "before_last_week")
    await expect(state).toContainText("por ahora queda pendiente")
    await expect(state).not.toContainText("no hay ganador")
    await card.getByText(/Ver clasificación completa/).click()
    const list = card.getByRole("list", { name: "Requisitos de Perseverancia" })
    await expect(list.getByLabel("pendiente de evaluación").first()).toBeVisible()
    await expect(list.locator("li", { hasText: "Plata Sin Semana" }).getByLabel("no cumple")).toHaveCount(0)

    await sim.scenario("lastWeek")
    await open(page, "/stats")
    await expect(state).toHaveAttribute("data-phase", "last_week")
    await expect(state).toContainText("Candidato provisional")
    await expect(card.locator(".chl-board li", { hasText: "Plata Sin Semana" })).toContainText("faltan")

    await sim.scenario("finished")
    await open(page, "/stats")
    await expect(state).toHaveAttribute("data-phase", "closed")
    await expect(state).toContainText("Ganador: Bronce Tenaz")
    await card.getByText(/Ver clasificación completa/).click()
    await expect(card.getByRole("list", { name: "Requisitos de Perseverancia" }).locator("li", { hasText: "Plata Sin Semana" }).getByLabel("no cumple")).toHaveCount(1)
  })
})

test.describe("REQ-RF-92 participantes no elegibles", () => {
  test.beforeEach(async ({ sim }) => {
    await sim.reset()
    await sim.scenario("finished")
  })

  test("Campeón general y Jugadores destacados sin descalificados; el ranking los identifica", async ({ page }) => {
    await open(page, "/stats")
    const champion = page.locator('[data-category="champion"]')
    await expect(champion.locator(".chl-board li").first()).toBeVisible()
    await expect(champion.locator(".chl-board")).not.toContainText("Descalificado")
    await expect(champion.getByTestId("champion-excluded")).toBeVisible()
    for (const id of ["specialist", "kda", "streak", "constant", "perseverance"]) {
      await expect(page.locator(`[data-category="${id}"] .chl-board`)).not.toContainText("Descalificado")
    }

    await open(page, "/")
    const featured = page.locator(".sg-featured-grid")
    await expect(featured.locator(".sg-featured-card").first()).toBeVisible()
    await expect(featured).not.toContainText("Descalificado")

    await open(page, "/ranking")
    await expect(page.getByTestId("admin-status").filter({ hasText: "Descalificado" }).first()).toBeVisible()
  })

  test("un cambio de estado desde la administración simulada se refleja y se restablece", async ({ page, sim }) => {
    await open(page, "/stats")
    const first = page.locator('[data-category="champion"] .chl-board li').first().locator(".chl-alias")
    const leader = (await first.textContent())!.trim()
    const state = (await (await page.request.get("/api/mock/state")).json()) as { participants: { id: string; alias: string }[] }
    const id = state.participants.find((p) => p.alias === leader)!.id
    await sim.admin({ action: "prizeEligible", participantId: id, value: false })
    await open(page, "/stats")
    await expect(first).not.toHaveText(leader)
    await sim.reset()
    await sim.scenario("finished")
    await open(page, "/stats")
    await expect(first).toHaveText(leader)
  })
})
