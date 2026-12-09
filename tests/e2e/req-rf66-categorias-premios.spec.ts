import { test, expect, relevantErrors } from "./fixtures/test"
import { challenges } from "./fixtures/mock-data"

/**
 * RF-66…RF-72 — Clasificaciones de las categorías con premio en /stats.
 * Los datos del mock se calculan con la misma lógica que el servidor (buildChallenges).
 */
test.describe("REQ-RF-66 Especialista, REQ-RF-67 Mejor KDA, REQ-RF-68 KDA perfecto, REQ-RF-69 Mejor Racha", () => {
  test("clasificaciones con sus criterios y desempates", async ({ page, evidence, errorLog }) => {
    await page.goto("/stats")

    const specialist = page.locator('[data-category="specialist"]')
    await expect(specialist.locator(".chl-board li").first()).toContainText(challenges.specialist[0].alias)
    await expect(specialist.locator(".chl-board li").first()).toContainText(`${challenges.specialist[0].value} victorias`)

    // Mejor KDA: solo quienes tienen más de 100 partidas; el resto ve cuántas le faltan.
    const kda = page.locator('[data-category="kda"]')
    await expect(kda.locator(".chl-board li")).toHaveCount(challenges.kda.length)
    for (const s of challenges.kda) await expect(kda.locator(".chl-board")).toContainText(s.alias)
    await expect(kda.locator(".chl-board")).not.toContainText("MockGamma")
    await kda.locator("summary").click()
    await expect(kda).toContainText("MockGamma")
    await expect(kda).toContainText(String(challenges.kdaPending.find((p) => p.alias === "MockGamma")!.remaining))

    const streak = page.locator('[data-category="streak"]')
    await expect(streak.locator(".chl-board li").first()).toContainText(challenges.streak[0].alias)

    const perfect = page.locator('[data-section="perfect-games"]')
    await expect(perfect.getByRole("heading", { name: "Partidas con KDA perfecto" })).toBeVisible()
    const topPerfect = [...challenges.players].sort((a, b) => b.perfectGames - a.perfectGames)[0]
    await expect(perfect.locator(".chl-board li").first()).toContainText(topPerfect.alias)
    await expect(perfect.locator(".chl-board li").first()).toContainText(`${topPerfect.perfectGames} perfectas`)

    await kda.scrollIntoViewIfNeeded()
    await evidence("categorias-especialista-kda-racha")
    await perfect.scrollIntoViewIfNeeded()
    await evidence("categoria-kda-perfecto")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-70 Perseverancia y REQ-RF-72 El Constante", () => {
  test("Perseverancia: penúltimo elegible y tabla de requisitos; El Constante: empate pendiente de sorteo", async ({ page, evidence, errorLog }) => {
    await page.goto("/stats")
    const perseverance = page.locator('[data-category="perseverance"]')
    const state = perseverance.getByTestId("perseverance-state")
    await expect(state).toBeVisible()
    // Elegibles en orden del ranking: MockAlfa (1), MockBeta (2), MockDelta (4) → penúltimo: MockBeta.
    await expect(state).toContainText("MockBeta")
    // RF-95: vista compacta + clasificación completa desplegable (sin tabla con scroll horizontal).
    await perseverance.getByText(/Ver clasificación completa/).click()
    const list = perseverance.getByRole("list", { name: "Requisitos de Perseverancia" })
    await expect(list.locator("li")).toHaveCount(5)
    // MockGamma: 85 partidas (no cumple "más de 100"), aunque su estado administrativo esté habilitado.
    await expect(list.locator("li", { hasText: "MockGamma" }).getByLabel("no cumple")).toHaveCount(1)
    await expect(list.locator("li", { hasText: "MockGamma" })).toContainText("85")
    await perseverance.scrollIntoViewIfNeeded()
    await evidence("categoria-perseverancia")

    const constant = page.locator('[data-category="constant"]')
    await expect(constant.getByTestId("constant-tie")).toContainText("MockAlfa")
    await expect(constant.getByTestId("constant-tie")).toContainText("sorteo")
    await constant.scrollIntoViewIfNeeded()
    await evidence("categoria-el-constante-empate")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("El Constante con sorteo registrado muestra ganador y verificación", async ({ page, mockApi, evidence, errorLog }) => {
    const tied = challenges.constant.filter((s) => s.position === 1)
    mockApi("/api/challenges", {
      ...challenges,
      constantDraw: { winnerKey: tied[0].key, method: 'SHA-256("<semilla>|<riot ids ordenados>") mod n', verification: "semilla=\"prueba-e2e\" · sha256=abc · índice=0 de 2", drawnAt: "2026-12-01T15:00:00.000Z", category: "constant", candidates: tied.map((t) => ({ key: t.key, alias: t.alias })) },
    })
    await page.goto("/stats")
    const draw = page.locator('[data-category="constant"]').getByTestId("constant-draw")
    await expect(draw).toContainText(`ganador ${tied[0].alias}`)
    await expect(draw).toContainText("SHA-256")
    await draw.scrollIntoViewIfNeeded()
    await evidence("categoria-el-constante-sorteo")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-71 reglamento de conducta y premios", () => {
  test("publica conductas prohibidas, sanciones y criterios sin 'por anunciar'", async ({ page, evidence, errorLog }) => {
    await page.goto("/reglamento")
    // Ciclo 4 (RF-103): mismas reglas con la redacción reorganizada del reglamento.
    for (const text of [
      "Trolear deliberadamente.", "Abandonar partidas deliberadamente.",
      "Sabotear intencionalmente el rendimiento del equipo.",
      "Coordinar derrotas o victorias con otras personas.", "Primera infracción de flameo", "Suspensión de un día",
    ]) await expect(page.getByText(text, { exact: true })).toBeVisible()
    await expect(page.getByText(/Perder partidas a propósito, incluido el/)).toBeVisible()
    await expect(page.getByText(/no son, por sí solos, una infracción/)).toBeVisible()
    await expect(page.getByText(/No se aplican sanciones automáticas/)).toBeVisible()
    for (const heading of ["Especialista (OTP)", "Mejor KDA", "Mejor Racha", "Perseverancia", "El Constante"]) {
      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible()
    }
    await expect(page.getByText("101 partidas válidas").first()).toBeVisible()
    await expect(page.getByText(/categorías, los montos y los criterios .* se publicarán/)).toHaveCount(0)
    await evidence("reglamento-conducta-premios")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
