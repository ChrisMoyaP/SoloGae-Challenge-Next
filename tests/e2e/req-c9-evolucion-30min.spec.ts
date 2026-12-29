import { test, expect, relevantErrors } from "./fixtures/test"
import { leaderboard } from "./fixtures/mock-data"
import { buildPlayerUrl } from "@/utils/playerUrl"

/** Datos reales de preproducción del 20/12 (hora de Chile = UTC-3). */
const slot = (hhmm: string) => new Date(`2026-12-20T${hhmm}:00-03:00`).toISOString()
const pt = (hhmm: string, tier: string, rank: string, lp: number, rankValue: number) => ({ slot: slot(hhmm), capturedAt: slot(hhmm), tier, rank, lp, rankValue })

const INTRADAY = {
  hours: 24,
  from: slot("15:30"),
  to: slot("23:30"),
  players: [
    { alias: "Diego", points: [pt("15:30", "EMERALD", "II", 74, 2374), pt("16:00", "EMERALD", "II", 52, 2352), pt("21:30", "EMERALD", "I", 17, 2417), pt("23:30", "EMERALD", "I", 12, 2412)] },
    { alias: "Meeex", points: [pt("15:30", "EMERALD", "II", 99, 2399), pt("22:30", "EMERALD", "III", 89, 2289), pt("23:30", "EMERALD", "III", 89, 2289)] },
  ],
}
const DAILY = [
  { alias: "Diego", snapshots: [{ date: "2026-12-20", tier: "EMERALD", rank: "I", lp: 12, rankValue: 2412 }, { date: "2026-12-21", tier: "EMERALD", rank: "I", lp: 12, rankValue: 2412 }] },
  { alias: "Meeex", snapshots: [{ date: "2026-12-20", tier: "EMERALD", rank: "III", lp: 89, rankValue: 2289 }, { date: "2026-12-21", tier: "EMERALD", rank: "III", lp: 89, rankValue: 2289 }] },
]

test.describe("REQ-RF-C9-06 evolución de rango cada 30 minutos (OBS-06)", () => {
  test.beforeEach(async ({ page, mockApi }) => {
    await page.clock.setFixedTime(new Date("2026-12-21T00:10:00-03:00"))
    mockApi("/api/snapshots", DAILY)
    mockApi("/api/snapshots/intraday", INTRADAY)
  })

  test("diario con todas las divisiones y vista cada 30 min con las capturas guardadas", async ({ page, evidence, errorLog }) => {
    await page.goto("/ranking")
    const chart = page.getByTestId("rank-chart")
    await expect(chart).toBeVisible()
    await chart.scrollIntoViewIfNeeded()
    // Eje Y completo: Sin clasificar, 28 divisiones, Maestro, Gran Maestro y Challenger.
    const ticks = chart.locator(".recharts-cartesian-axis-tick-value")
    await expect(ticks.first()).toBeVisible()
    const labels = await chart.locator(".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value").allTextContents()
    expect(labels).toHaveLength(32)
    expect(labels).toEqual(expect.arrayContaining(["Sin clasificar", "Hierro IV", "Esm I", "Dia I", "Maestro", "Gran Maestro", "Challenger"]))
    await expect(chart.getByTestId("rank-chart-badge")).toHaveText("Histórico")
    await evidence("evolucion-diaria-eje-completo")

    const intradayReq = page.waitForRequest((r) => r.url().includes("/api/snapshots/intraday?hours=24"))
    await chart.getByRole("button", { name: "Cada 30 min · 24 h" }).click()
    await intradayReq
    await expect(chart).toHaveAttribute("data-mode", "h24")
    await expect(chart.getByTestId("rank-chart-badge")).toHaveText("Última captura 23:30")
    // 5 franjas distintas en el eje X (15:30, 16:00, 21:30, 22:30, 23:30); Diego 4 puntos y Meeex 3.
    // Recharts 3 dibuja los puntos en una capa aparte: 4 + 3 = 7 capturas reales, sin interpolar.
    await expect(chart.locator(".recharts-line-dots")).toHaveCount(2)
    await expect(chart.locator(".recharts-line-dot")).toHaveCount(7)
    await evidence("evolucion-cada-30-min")

    const req48 = page.waitForRequest((r) => r.url().includes("/api/snapshots/intraday?hours=48"))
    await chart.getByRole("button", { name: "48 h" }).click()
    await req48
    await chart.getByRole("button", { name: "Diario" }).click()
    await expect(chart.getByTestId("rank-chart-badge")).toHaveText("Histórico")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("quien no tiene rango aparece al final, en la franja Sin clasificar", async ({ page, mockApi, evidence, errorLog }) => {
    const row = (alias: string, ranked: boolean) => ({ ...leaderboard[0], base: { ...leaderboard[0].base, alias, gameName: alias }, data: { ...leaderboard[0].data, soloQ: ranked ? leaderboard[0].data.soloQ : null } })
    mockApi("/api/leaderboard", [row("Diego", true), row("Meeex", true), row("Nueva A", false), row("Nueva B", false)])
    await page.goto("/ranking")
    const chart = page.getByTestId("rank-chart")
    await chart.scrollIntoViewIfNeeded()
    const band = chart.locator(".recharts-cartesian-axis-tick-value", { hasText: "Sin clasificar" })
    await expect(band).toHaveCount(1)
    const lowest = chart.locator(".recharts-cartesian-axis-tick-value", { hasText: "Esm III" })
    expect((await band.boundingBox())!.y).toBeGreaterThan((await lowest.boundingBox())!.y)
    await expect(chart.locator(".recharts-line-curve")).toHaveCount(4)
    await evidence("evolucion-sin-clasificar")

    await chart.getByRole("button", { name: "Cada 30 min · 24 h" }).click()
    await expect(chart.locator(".recharts-line-curve")).toHaveCount(4)
    await expect(chart.locator(".recharts-line-dot")).toHaveCount(7) // sin capturas inventadas
    // Ocultar a los sin clasificar quita sus líneas; la franja es parte fija de la escala.
    await chart.locator(".recharts-legend-item", { hasText: "Nueva A" }).click()
    await chart.locator(".recharts-legend-item", { hasText: "Nueva B" }).click()
    await expect(chart.locator(".recharts-line-curve")).toHaveCount(2)
    await expect(band).toHaveCount(1)
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test("REQ-RF-C9-06 desmarcar y marcar todo, y rangos en español al pasar el cursor", async ({ page, mockApi, evidence }) => {
  mockApi("/api/snapshots", DAILY)
  await page.goto("/ranking")
  const chart = page.getByTestId("rank-chart")
  const lines = chart.locator(".recharts-line-curve")
  await expect(lines).toHaveCount(2)
  await chart.locator(".recharts-wrapper").hover({ position: { x: 150, y: 300 } }) // cerca del primer día
  await expect(chart.getByText("Esmeralda I · 12 LP")).toBeVisible()
  await expect(chart.getByText(/EMERALD/)).toHaveCount(0)
  await evidence("evolucion-tooltip-espanol")

  await chart.getByRole("button", { name: "Desmarcar todo" }).click()
  await expect(lines).toHaveCount(0)
  await evidence("evolucion-desmarcar-todo")
  // Con uno marcado a mano vuelve a ofrecer desmarcar.
  await chart.locator(".recharts-legend-item", { hasText: "Diego" }).click()
  await expect(lines).toHaveCount(1)
  await chart.getByRole("button", { name: "Desmarcar todo" }).click()
  await chart.getByRole("button", { name: "Marcar todo", exact: true }).click()
  await expect(lines).toHaveCount(2)
})

test("REQ-RF-C9-06 la evolución iguala el alto de la predicción con muchos participantes", async ({ page, mockApi, evidence }) => {
  mockApi("/api/snapshots", [...DAILY, { alias: "Top", snapshots: [{ date: "2026-12-20", tier: "CHALLENGER", rank: "I", lp: 2000, rankValue: 4900 }, { date: "2026-12-21", tier: "CHALLENGER", rank: "I", lp: 2050, rankValue: 4950 }] }])
  mockApi("/api/prediction", Array.from({ length: 21 }, (_, i) => ({ alias: `J${i}`, gameName: `J${i}`, tagLine: "E2E", pct: 21 - i })))
  await page.goto("/ranking")
  const chart = page.getByTestId("rank-chart")
  await expect(chart.locator(".recharts-line-dot").first()).toBeVisible()
  if (page.viewportSize()!.width > 1100) {
    const a = (await chart.boundingBox())!
    const b = (await page.locator("#prediccion").boundingBox())!
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1)
    await expect(chart.locator(".recharts-yAxis-tick-labels .recharts-cartesian-axis-tick-value")).toHaveCount(32)
  }
  await chart.scrollIntoViewIfNeeded()
  await evidence("evolucion-alto-prediccion")
})

test.describe("REQ-RF-C9-06 evolución de rango en el perfil", () => {
  test.beforeEach(async ({ page, mockApi }) => {
    await page.clock.setFixedTime(new Date("2026-12-21T00:10:00-03:00"))
    mockApi("/api/snapshots", [
      { alias: "MockAlfa", snapshots: [{ date: "2026-12-20", tier: "EMERALD", rank: "II", lp: 94, rankValue: 2394 }, { date: "2026-12-21", tier: "EMERALD", rank: "II", lp: 66, rankValue: 2366 }] },
    ])
    // Solo el jugador del perfil se dibuja, aunque la respuesta traiga a todos.
    mockApi("/api/snapshots/intraday", { ...INTRADAY, players: [{ alias: "MockAlfa", points: INTRADAY.players[0].points }, INTRADAY.players[1]] })
  })

  test("eje por división, variación en LP y vista cada 30 min del jugador", async ({ page, evidence, errorLog }) => {
    await page.goto(buildPlayerUrl("MockAlfa", "E2E"))
    const trend = page.getByTestId("player-rank-trend")
    await expect(trend).toBeVisible()
    await trend.scrollIntoViewIfNeeded()
    await expect(trend.getByTestId("player-trend-delta")).toHaveText("−28 LP")
    const labels = await trend.locator(".recharts-cartesian-axis-tick-value").allTextContents()
    expect(labels).toEqual(expect.arrayContaining(["Esm III", "Esm II", "Esm I", "Dia IV"]))
    expect(labels.join(" ")).not.toMatch(/\b23\d\d\b|\b24\d\d\b/) // sin puntaje crudo
    await evidence("perfil-evolucion-diaria")

    const req = page.waitForRequest((r) => r.url().includes("/api/snapshots/intraday?hours=24"))
    await trend.getByRole("button", { name: "24 h" }).click()
    await req
    await expect(trend).toHaveAttribute("data-mode", "h24")
    await expect(trend.locator(".recharts-area-dot")).toHaveCount(4) // solo MockAlfa (Meeex no)
    await expect(trend.getByTestId("player-trend-delta")).toHaveText("+38 LP") // 2374 → 2412
    await expect(trend.getByText(/última 23:30/)).toBeVisible()
    await evidence("perfil-evolucion-30-min")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
