import { test, expect, relevantErrors } from "./fixtures/test"
import { buildPlayerUrl } from "@/utils/playerUrl"

const PROFILE = buildPlayerUrl("MockAlfa", "E2E")

test.describe("REQ-RF-09 parametrización del evento", () => {
  test("el encabezado del ranking usa el nombre configurado", async ({ page, evidence, errorLog }) => {
    await page.goto("/ranking")
    await expect(page.locator(".sg-hero-kicker").first()).toHaveText("SOLOGAE E2E")
    await expect(page.getByRole("heading", { name: /RANKING GENERAL/ })).toBeVisible()
    await evidence("ranking-encabezado")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-03 ranking unificado multirregión", () => {
  test("muestra la región de cada participante y filtra sin alterar la posición global", async ({ page, evidence, errorLog }) => {
    await page.goto("/ranking")
    const beta = page.locator("tr.participant-row", { hasText: "MockBeta" })
    await expect(beta.locator(".region-chip")).toHaveText("EUW")
    await expect(page.locator("tr.participant-row", { hasText: "MockEpsilon" }).locator(".region-chip")).toHaveText("KR")
    await evidence("ranking-multirregion")

    const select = page.getByLabel("Filtrar por región")
    await expect(select.locator("option")).toHaveText([
      "Todas las regiones", "LAS (Latinoamérica Sur)", "NA (Norteamérica)", "EUW (Europa Oeste)", "KR (Corea)",
    ])
    await select.selectOption("EUW1")
    await expect(page.locator("tr.participant-row")).toHaveCount(1)
    await expect(beta.locator(".pos-badge")).toHaveText("2")
    await expect(page).toHaveURL(/region=EUW1/)
    await evidence("ranking-filtro-euw")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-19 desafíos y premios", () => {
  test("muestra la distribución del pozo y las categorías vigentes", async ({ page, evidence, errorLog }) => {
    await page.goto("/premios")
    await expect(page.getByRole("heading", { name: "Distribución de premios" })).toBeVisible()
    // 5 participantes activos × $15.000 = $75.000 (estimado)
    await expect(page.getByTestId("prize-pool-total")).toHaveText("$75.000")
    await expect(page.getByTestId("prize-pool-basis")).toHaveText("Pozo estimado")

    // D3 (ciclo 6) reemplaza "sin montos": con 5 inscripciones ($75.000) se aplica la prioridad
    // 50 % → Top 2 → El Constante → tercios: 37.500 / 30.000 / 7.500 (reducido) / $0.
    await expect(page.getByText(/Pozo insuficiente \(5 inscripciones\)/)).toBeVisible()
    await expect(page.locator('[data-category-row="constant"]').getByTestId("prize-reduced")).toContainText("Reducido por pozo insuficiente (de $15.000)")
    await expect(page.locator('[data-category-row="kda"]').getByTestId("prize-reduced")).toHaveText("$0 por pozo insuficiente")
    await expect(page.getByTestId("prize-redistribution")).toHaveCount(0)
    // Condiciones de obtención, reparto y acumulación (trasladadas desde Desafíos).
    await expect(page.locator("[data-condition]")).toHaveCount(6)
    await expect(page.locator("details[open]")).toHaveCount(0)
    await page.getByText("Acumulación de premios", { exact: true }).click()
    await expect(page.getByText(/^1\) Campeón general/)).toBeVisible()
    await evidence("premios-pozo")

    // Desafíos: clasificaciones con el monto de cada categoría, sin el bloque del pozo.
    await page.goto("/stats")
    await expect(page.getByRole("heading", { name: "Distribución de premios" })).toHaveCount(0)
    await expect(page.getByTestId("prize-pool-total")).toHaveCount(0)
    const champion = page.locator('[data-category="champion"]')
    await expect(champion.locator(".chl-card-amount")).toHaveText("$37.500")
    await expect(champion.locator(".chl-board li").first()).toContainText("MockAlfa")
    // RF-C6-02: Top 2 = segundo habilitado del ranking general.
    const runnerUp = page.locator('[data-category="runner_up"]')
    await expect(runnerUp.locator(".chl-board li").first()).toContainText("MockBeta")
    await expect(runnerUp.getByTestId("result-runner_up")).toContainText("Ganador: MockBeta")
    await expect(page.locator('[data-category="kda"] .chl-board li')).not.toHaveCount(0)
    await expect(page.locator('[data-category="streak"] .chl-board li')).not.toHaveCount(0)
    // Las seis categorías vigentes del ciclo 6 (sin "por anunciar" ni "criterio por confirmar").
    await expect(page.locator('[data-category="specialist"] .chl-board li')).not.toHaveCount(0)
    await expect(page.locator("[data-category]")).toHaveCount(6)
    await expect(page.locator('[data-category="perseverance"]')).toHaveCount(0)
    await expect(page.getByText("Perseverancia")).toHaveCount(0)
    await expect(page.getByText(/por anunciar|criterio por confirmar/i)).toHaveCount(0)

    // RF-12 / RF-14: sin premios retirados.
    await expect(page.getByText(/mayor progresi/i)).toHaveCount(0)
    await expect(page.getByText(/5v5|5 vs 5/i)).toHaveCount(0)
    await evidence("desafios-premios")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("estado de error: sin clasificaciones no rompe la página", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/challenges", { error: "fallo simulado" }, 500)
    await page.goto("/stats")
    await expect(page.locator('[data-category="kda"]')).toContainText("No se pudo cargar la clasificación")
    await evidence("desafios-error")
    expect(errorLog.pageErrors).toEqual([])
  })

  test("estado sin información: pozo sin participantes", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/leaderboard", [])
    mockApi("/api/challenges", { generatedAt: "", kdaMinGames: 100, players: [], specialist: [], streak: [], kda: [], kdaPending: [], constant: [], constantDraw: null, resolutions: { champion: null, runnerUp: null }, constantDays: { elapsed: 0, remaining: 8, total: 8 } })
    await page.goto("/premios")
    await expect(page.getByText("Aún no hay participantes considerados para calcular el pozo.")).toBeVisible()
    await evidence("premios-sin-datos")
    await page.goto("/stats")
    await expect(page.locator('[data-category="streak"]')).toContainText("Aún no hay partidas válidas")
    await evidence("desafios-sin-datos")
    expect(errorLog.pageErrors).toEqual([])
  })
})

test.describe("REQ-RF-58 histórico reconstruido y REQ-RF-59 gráficos por hora/día", () => {
  test("el perfil distribuye las partidas por su fecha real y permite cambiar granularidad y periodo", async ({ page, evidence, errorLog }) => {
    await page.goto(PROFILE)
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    const history = page.getByTestId("performance-history")
    await expect(history).toBeVisible()
    await expect(history.locator(".ph-summary")).toContainText("9 partidas")
    // Torneo E2E 23–30 nov: 23, 24 y 27 sin partidas; 30 posterior a la última sincronización.
    await expect(history).toContainText("3 días sin partidas")
    await expect(history).toContainText("1 día sin información")
    await expect(history.locator(".recharts-bar-rectangle").first()).toBeVisible()
    await history.scrollIntoViewIfNeeded()
    await evidence("perfil-rendimiento-diario")

    await history.getByRole("button", { name: "Por hora" }).click()
    await expect(history.getByRole("button", { name: "Por hora" })).toHaveAttribute("aria-pressed", "true")
    await evidence("perfil-rendimiento-horario-torneo")

    await history.getByRole("button", { name: "Fecha" }).click()
    const date = history.getByLabel("Fecha específica")
    await expect(date).toHaveValue("2026-11-29")
    await expect(history.locator(".ph-summary")).toContainText("3 partidas")
    await evidence("perfil-selector-fecha-horario")

    await date.fill("2026-11-27")
    await expect(history.locator(".ph-summary")).toContainText("0 partidas")
    await expect(history).toContainText("Sin partidas en el periodo seleccionado.")

    await history.getByRole("button", { name: "Torneo" }).click()
    await history.getByLabel("Métrica").selectOption("winrate")
    await evidence("perfil-winrate-acumulado")
    await history.getByLabel("Métrica").selectOption("kda")
    await history.getByLabel("Métrica").selectOption("streak")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("muestra la limitación del LP histórico y el progreso en desafíos", async ({ page, mockApi, evidence, errorLog }) => {
    // Escenario reportado: un solo snapshot de rango (día 1) y partidas de varios días.
    mockApi("/api/snapshots", [{ alias: "MockAlfa", snapshots: [{ date: "2026-11-25", tier: "DIAMOND", rank: "II", lp: 20, rankValue: 2520 }] }])
    await page.goto(PROFILE)
    await expect(page.getByText(/Solo hay un registro diario de rango/)).toBeVisible()
    await page.getByRole("button", { name: "Logros", exact: true }).click()
    const progress = page.getByRole("region", { name: "Progreso en desafíos" })
    await expect(progress).toBeVisible()
    await expect(progress.locator("tbody tr")).toHaveCount(6) // ciclo 6: seis categorías (con Top 2, sin Perseverancia)
    await expect(progress.locator("tbody tr").nth(1)).toContainText("Top 2")
    await expect(progress).not.toContainText("Perseverancia")
    await expect(progress.locator("tbody tr").first()).toContainText("1° de 5")
    await progress.scrollIntoViewIfNeeded()
    await evidence("perfil-progreso-desafios")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("estado de error del historial", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/player/history", { error: "fallo simulado" }, 500)
    await page.goto(PROFILE)
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    await expect(page.getByText("No se pudo cargar el historial de partidas.")).toBeVisible()
    await evidence("perfil-historial-error")
    expect(errorLog.pageErrors).toEqual([])
  })
})
