import { expect, open, test } from "./fixture"

/**
 * RF-84/86/87/89 — Recorrido del sitio en modo simulación con datos ficticios y la lógica real.
 * Cada prueba parte de "Restablecer simulación" y fija su escenario por la API del simulador.
 */
test.describe.configure({ mode: "serial" })

test.describe("REQ-RF-89 modo simulación", () => {
  test.beforeEach(async ({ sim }) => {
    await sim.reset()
  })

  test.afterEach(async ({ errorLog }) => {
    expect(errorLog.pageErrors, "errores de JavaScript en la página").toEqual([])
    expect(errorLog.blockedExternal, "el navegador intentó salir a hosts externos no permitidos").toEqual([])
  })

  test("indicador MODO SIMULACIÓN y panel plegable con estado persistente", async ({ page, sim, evidence }) => {
    await sim.scenario("middle")
    await open(page, "/")
    const badge = page.getByTestId("mock-badge")
    await expect(badge).toContainText("MODO SIMULACIÓN")
    await badge.click()
    await expect(page.getByTestId("mock-summary")).toContainText("En curso · día 17")
    await evidence("01-inicio-panel-abierto")

    await page.getByRole("button", { name: "Minimizar" }).click()
    await expect(page.getByTestId("mock-summary")).toHaveCount(0)
    await expect(badge).toBeVisible()

    // El escenario persiste al navegar (estado en el servidor de simulación).
    await page.getByRole("link", { name: /Ranking/ }).first().click()
    await page.waitForURL("**/ranking")
    await badge.click()
    await expect(page.getByTestId("mock-summary")).toContainText("Mitad del torneo")
  })

  test("Inicio: streams simulados, cambio sin recarga y estados de Twitch", async ({ page, sim, evidence }) => {
    await sim.scenario("middle")
    await open(page, "/")
    const streams = page.getByTestId("home-streams")
    await expect(streams).toHaveAttribute("data-state", "live")
    await expect(streams).toHaveAttribute("data-count", "3")
    const iframe = streams.locator("iframe[data-channel]")
    await expect(iframe).toHaveAttribute("src", /\/api\/mock\/player\?channel=/)
    const first = await iframe.getAttribute("data-channel")
    await evidence("02-inicio-streams")

    // Cambiar de stream: solo cambia el canal del reproductor (misma página, sin recarga).
    await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true))
    await streams.locator(".hs-item[aria-pressed='false']").first().click()
    await expect(iframe).not.toHaveAttribute("data-channel", first ?? "")
    expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true)

    // Panel → Twitch, sin recargar la página.
    await page.getByTestId("mock-badge").click()
    await page.getByText("Twitch (sin recargar)").click()
    await page.getByRole("button", { name: "Finalizar stream seleccionado" }).click()
    await expect(streams).toHaveAttribute("data-count", "2")
    await page.getByRole("button", { name: "6", exact: true }).click()
    await expect(streams).toHaveAttribute("data-count", "6")
    await page.getByRole("button", { name: "0", exact: true }).click()
    await expect(streams).toHaveAttribute("data-state", "empty")
    await expect(streams).toContainText("No hay participantes en directo")
    await evidence("03-inicio-sin-streams")
    await page.getByRole("button", { name: "Error de Twitch" }).click()
    await expect(streams).toHaveAttribute("data-state", "error")
    expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true)
  })

  test("Próximamente: cuenta regresiva y sin partidas", async ({ page, sim, evidence }) => {
    await sim.scenario("soon")
    await open(page, "/")
    await expect(page.getByTestId("tournament-timer")).toContainText("Comienza en")
    await evidence("04-proximamente")
  })

  test("Finalizado: torneo cerrado y resultados finales", async ({ page, sim, evidence }) => {
    await sim.scenario("finished")
    await open(page, "/")
    await expect(page.getByTestId("tournament-timer")).toContainText("Finalizado")
    await open(page, "/stats")
    await expect(page.getByTestId("result-runner_up")).toHaveAttribute("data-outcome", "final")
    await evidence("05-desafios-finalizado")
  })

  test("Ranking con los participantes ficticios", async ({ page, sim, evidence }) => {
    await sim.scenario("lastWeek")
    await open(page, "/ranking")
    await expect(page.getByText("Aurora Boreal").first()).toBeVisible()
    await expect(page.getByText("Recién Llegado").first()).toBeVisible()
    await evidence("06-ranking")
  })

  test("Desafíos: empates de El Constante y sorteo con la lógica real", async ({ page, sim, evidence }) => {
    await sim.scenario("constantTie")
    await open(page, "/stats")
    await expect(page.getByTestId("constant-tie")).toContainText("Constante Eterno")
    await expect(page.getByTestId("constant-tie")).toContainText("Constante Fiel")
    await evidence("07-empate-constante")
    await sim.admin({ action: "draw", seed: "semilla-publica-simulada-2027" })
    await open(page, "/stats")
    await expect(page.getByTestId("constant-draw")).toContainText("Sorteo registrado")
    await evidence("08-sorteo-constante")
  })

  // Ciclo 7 (RF-C7-05): el pozo ya no se fija con "pagos confirmados"; depende de los participantes
  // confirmados (inscripción no retirada) hasta que se congela al inicio.
  test("Pozo: participantes confirmados y congelamiento", async ({ page, sim, evidence }) => {
    await sim.scenario("middle")
    await open(page, "/premios")
    const total = page.getByTestId("prize-pool-total")
    await expect(total).toBeVisible()
    const before = await total.textContent()
    const state = await (await page.request.get("/api/mock/state")).json()
    const victim = state.participants.find((p: { competitionStatus: string }) => p.competitionStatus === "active")
    await sim.admin({ action: "status", participantId: victim.id, value: "withdrawn" })
    await open(page, "/premios")
    await expect(total).not.toHaveText(before ?? "")
    await evidence("09-pozo-participantes-confirmados")
  })

  test("Estadísticas y perfil con historial, actividad y rachas", async ({ page, sim, evidence }) => {
    await sim.scenario("lastWeek")
    await open(page, "/stats#estadisticas")
    await evidence("10-estadisticas")
    await open(page, "/player/HierroNocturno~SIM")
    await expect(page.getByText("Hierro Nocturno").first()).toBeVisible()
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    await expect(page.getByTestId("performance-history")).toBeVisible()
    await page.getByRole("button", { name: "Logros", exact: true }).click()
    await expect(page.getByTestId("ta-qualified")).toBeVisible()
    await evidence("11-perfil-hierro-nocturno")
  })

  test("Sin información y errores de API: estados vacíos sin romper la página", async ({ page, sim, evidence }) => {
    await sim.scenario("noData")
    await open(page, "/ranking")
    await evidence("12-sin-informacion")
    await sim.scenario("apiErrors")
    await open(page, "/")
    await expect(page.getByTestId("home-streams")).toHaveAttribute("data-state", "error")
    await evidence("13-errores-api")
  })

  test("Páginas legales e importador", async ({ page, evidence }) => {
    for (const [url, name] of [["/reglamento", "14-reglamento"], ["/terminos-y-condiciones", "15-terminos"], ["/politica-de-privacidad", "16-privacidad"], ["/admin/importar-participantes", "17-importador"]] as const) {
      const res = await page.goto(url, { waitUntil: "domcontentloaded" })
      expect(res?.status()).toBe(200)
      await evidence(name)
    }
  })
})

test.describe("REQ-RF-89 recorrido de perfiles", () => {
  test("cada perfil ficticio carga sin errores", async ({ page, sim, errorLog }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Recorrido completo solo en escritorio (móvil cubre una muestra arriba).")
    test.setTimeout(600_000)
    await sim.reset()
    await sim.scenario("finished")
    const state = (await (await page.request.get("/api/mock/state")).json()) as { participants: { gameName: string; tagLine: string; alias: string }[] }
    // 20 perfiles originales + 5 del ciclo 5 (RF-126): también se recorren.
    expect(state.participants).toHaveLength(25)
    for (const p of state.participants) {
      const res = await page.goto(`/player/${encodeURIComponent(p.gameName)}~${encodeURIComponent(p.tagLine)}`, { waitUntil: "domcontentloaded" })
      expect(res?.status(), p.alias).toBe(200)
      await expect(page.getByText(p.alias).first()).toBeVisible()
      await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => {})
    }
    expect(errorLog.pageErrors).toEqual([])
    expect(errorLog.serverErrors).toEqual([])
  })
})
