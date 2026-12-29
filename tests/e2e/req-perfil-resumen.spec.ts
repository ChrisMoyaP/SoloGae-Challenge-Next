import { test, expect, relevantErrors } from "./fixtures/test"
import { leaderboard, rf63History } from "./fixtures/mock-data"
import { buildPlayerUrl } from "@/utils/playerUrl"

const PROFILE = buildPlayerUrl("MockAlfa", "E2E")

test.describe("REQ-PERFIL-RESUMEN Resumen simplificado", () => {
  test("Resumen esencial y un solo contenido por pestaña", async ({ page, evidence, errorLog }) => {
    await page.goto(PROFILE)
    const titles = page.locator(".sg-prof-card-title")
    await expect(titles).toHaveText(["Rango actual", "SoloGae E2E", "Datos principales", "Evolución de rango", "Campeones más jugados", "Roles jugados", "Últimas partidas"])
    // Promedios de todo el torneo (/api/participants/detail).
    await expect(page.getByTestId("player-metrics")).toContainText("3.75")
    await expect(page.getByTestId("player-metrics")).toContainText("55%")
    await expect(page.getByText("Jugador activo")).toBeVisible()
    await expect(page.getByText(/^Región: /)).toBeVisible()
    // Campeones y roles de todo el torneo (/api/player/history): 9 partidas.
    const champs = page.getByTestId("champion-table").locator("tbody tr")
    await expect(champs).toHaveCount(2)
    await expect(champs.first()).toContainText("Ahri")
    await expect(champs.first()).toContainText("7")
    await expect(page.getByTestId("role-strip").locator("li")).toHaveText([/Mid.*78%.*7 part\./, /Top.*22%.*2 part\./])
    await expect(page.getByText("Rol: Mid")).toBeVisible()
    await evidence("resumen")

    const tab = (name: string) => page.getByRole("button", { name, exact: true }).click()
    await tab("Estadísticas")
    await expect(titles).toHaveText(["Evolución del rendimiento", "Patrones de juego"])
    await expect(page.getByTestId("performance-history")).toBeVisible()
    await tab("Historial")
    await expect(titles).toHaveText(["Historial de partidas"])
    await tab("Campeones")
    await expect(titles).toHaveText(["Campeones jugados"])
    const stats = page.getByTestId("champion-stats")
    const rows = stats.locator("tbody tr")
    await expect(rows).toHaveText([/^Ahri7.*7\.441322° de 3 ▾$/, /^Zed2.*6\.8——1° de 1$/])
    // El puesto abre la lista de rivales; con un solo jugador no hay nada que abrir.
    await expect(stats.locator("tbody").getByRole("button")).toHaveCount(1)
    await stats.getByRole("button", { name: "2° de 3" }).click()
    const rivals = stats.getByRole("region", { name: "Puestos con Ahri" })
    await expect(rivals.locator("li")).toHaveText([/^1°MockBeta6 victorias de 1060% WR/, /^2°MockAlfa/, /^3°MockGamma1 victoria de 2/])
    await expect(rivals.locator("li.is-me")).toContainText("MockAlfa")
    await expect(rivals.getByRole("link", { name: "MockBeta" })).toHaveAttribute("href", /MockBeta/)
    await evidence("campeones")
    await stats.getByRole("button", { name: "2° de 3" }).click()
    await expect(rivals).toHaveCount(0)
    await stats.getByRole("button", { name: "Puesto en el torneo" }).click()
    await expect(rows.first()).toContainText("Zed")
    await expect(stats.getByRole("columnheader", { name: "Puesto en el torneo" })).toHaveAttribute("aria-sort", "ascending")
    // Sin dato va al final en ambos sentidos.
    await stats.getByRole("button", { name: "Pentakills" }).click()
    await expect(rows.last()).toContainText("Zed")
    await stats.getByRole("button", { name: "Pentakills" }).click()
    await expect(rows.last()).toContainText("Zed")
    await tab("Logros")
    await expect(titles).toHaveText(["Récords personales", "Calendario de constancia"])
    await expect(page.getByRole("region", { name: "Progreso en desafíos" })).toBeVisible()
    await expect(page.getByTestId("ta-qualified")).toBeVisible()
    const records = page.getByTestId("player-records").locator("tbody tr")
    await expect(records).toHaveCount(5)
    await expect(records.nth(0)).toContainText("Más asesinatos19Zed")
    await expect(records.nth(2)).toContainText("65.351")
    await expect(records.nth(4)).toContainText("55:01")
    await evidence("logros")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("si falla el historial, campeones y roles lo indican", async ({ page, mockApi }) => {
    mockApi("/api/player/history", { error: "fallo simulado" }, 500)
    await page.goto(PROFILE)
    await expect(page.getByText("No se pudieron cargar las partidas del torneo.")).toHaveCount(2, { timeout: 15_000 })
  })

  test("patrones de juego: sesiones, horario, duración y lado", async ({ page, mockApi, evidence }) => {
    mockApi("/api/player/history", rf63History) // 10 válidas (un remake excluido) en 7 sesiones
    await page.goto(PROFILE)
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    const patterns = page.getByTestId("play-patterns")
    await expect(patterns).toContainText("4 h 56 min")
    await expect(patterns.locator("dd").nth(1)).toHaveText("1.4")
    const rows = (name: string) => patterns.getByRole("region", { name }).locator("li")
    await expect(rows("Después de ganar o perder")).toHaveText([/victoria100%2 partidas · pocas partidas/, /derrota100%1 partida · pocas partidas/])
    await expect(rows("Según la partida de la sesión").last()).toContainText("Sin partidas")
    await expect(rows("Por horario")).toHaveCount(4)
    await expect(rows("Por duración").nth(1)).toHaveClass("is-high")
    await expect(rows("Lado del mapa")).toHaveCount(2)
    await evidence("patrones")
  })

  test("récords: sin partidas y con error", async ({ page, mockApi }) => {
    const region = page.getByRole("region", { name: "Récords personales", exact: true })
    mockApi("/api/player/records", [])
    await page.goto(PROFILE)
    await page.getByRole("button", { name: "Logros", exact: true }).click()
    await expect(region).toContainText("Aún no hay partidas registradas")
    mockApi("/api/player/records", { error: "fallo simulado" }, 500)
    await page.reload()
    await page.getByRole("button", { name: "Logros", exact: true }).click()
    await expect(region).toContainText("No se pudieron cargar los récords.", { timeout: 15_000 })
  })

  for (const [competitionStatus, label] of [["withdrawn", "Retirado"], ["disqualified", "Descalificado"], ["suspended", "Suspendido"]] as const) {
    test(`muestra ${label} en vez de Jugador activo`, async ({ page, mockApi }) => {
      mockApi("/api/leaderboard", leaderboard.map((r) => (r.base.gameName === "MockAlfa" ? { ...r, base: { ...r.base, competitionStatus } } : r)))
      await page.goto(PROFILE)
      await expect(page.locator(".sg-prof-online-dot")).toHaveText(`● ${label}`)
    })
  }
})
