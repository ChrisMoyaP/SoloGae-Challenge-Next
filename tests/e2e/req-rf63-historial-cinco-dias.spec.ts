import { test, expect, relevantErrors } from "./fixtures/test"
import { rf63History } from "./fixtures/mock-data"
import { buildPlayerUrl } from "@/utils/playerUrl"

const PROFILE = buildPlayerUrl("MockAlfa", "E2E")

test.describe("REQ-RF-63 histórico de 5 días con sincronización tardía", () => {
  test.beforeEach(async ({ page, mockApi }) => {
    // Hora del navegador fija tras la sincronización del día 5 (28-nov, 13:00 Chile).
    await page.clock.setFixedTime(new Date("2026-11-28T14:00:00-03:00"))
    mockApi("/api/player/history", rf63History)
    mockApi("/api/snapshots", [{ alias: "MockAlfa", snapshots: [{ date: "2026-11-24", tier: "DIAMOND", rank: "II", lp: 20, rankValue: 2520 }] }])
  })

  test("gráfico diario y horario con las partidas en su fecha real (sin LP inventado)", async ({ page, evidence, errorLog }) => {
    await page.goto(PROFILE)
    const history = page.getByTestId("performance-history")
    await expect(history).toBeVisible()
    // 11 partidas recibidas: 1 remake excluido → 10 válidas.
    await expect(history.locator(".ph-summary")).toContainText("10 partidas")
    await expect(history.locator(".recharts-bar-rectangle").first()).toBeVisible()
    await history.scrollIntoViewIfNeeded()
    await evidence("historial-5-dias-diario")

    await history.getByRole("button", { name: "Fecha" }).click()
    const date = history.getByLabel("Fecha específica")
    await date.fill("2026-11-25")
    await history.getByRole("button", { name: "Por hora" }).click()
    // 25-nov: 00:03, 14:00 y 21:00 (el remake de las 18:00 no cuenta).
    await expect(history.locator(".ph-summary")).toContainText("3 partidas")
    await evidence("historial-5-dias-horario-25nov")

    await date.fill("2026-11-24")
    await expect(history.locator(".ph-summary")).toContainText("3 partidas") // incluye la de las 23:58
    await date.fill("2026-11-26")
    await expect(history.locator(".ph-summary")).toContainText("0 partidas")

    await expect(page.getByText(/Solo hay un registro diario de rango/)).toBeVisible()
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("calendario de constancia, partidas perfectas y rachas coinciden con el historial", async ({ page, evidence, errorLog }) => {
    await page.goto(PROFILE)
    const activity = page.getByRole("region", { name: "Actividad en el torneo" })
    await expect(activity).toBeVisible()
    // Días con ≥3 válidas: 24 (3) y 25 (3) → 2. El 28 lleva 3 y también cumple → 3.
    await expect(activity.getByTestId("ta-qualified")).toHaveText("3")
    await expect(activity.getByTestId("ta-perfect")).toHaveText("3") // 9/0/7 ×2 y 3/0/12
    await expect(activity.getByTestId("ta-best-streak")).toHaveText("3")
    await expect(activity.locator('[data-status="met"]')).toHaveCount(3)
    await expect(activity.locator('[data-status="none"]')).toHaveCount(2) // 23 y 26 (27 tiene 1 → parcial)
    await expect(activity.locator('[data-status="partial"]')).toHaveCount(1)
    await activity.scrollIntoViewIfNeeded()
    // Ciclo 8: el calendario ocupa todo el ancho de su sección; 7 columnas iguales alineadas con los días.
    const cal = (await activity.locator(".ta-calendar").boundingBox())!
    const section = (await activity.locator("section").first().boundingBox())!
    expect(Math.abs(cal.width - section.width)).toBeLessThanOrEqual(2)
    const heads = await activity.locator(".ta-weekdays span").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width } }))
    const cells = await activity.locator(".ta-calendar > li").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height } }))
    cells.forEach((c, i) => {
      expect(Math.abs(c.x - heads[i % 7].x)).toBeLessThanOrEqual(1) // misma columna que su día
      expect(Math.abs(c.w - heads[0].w)).toBeLessThanOrEqual(1) // columnas iguales
      expect(c.h).toBeLessThan(c.w + 1) // rectangulares (no más altas que anchas)
    })
    await evidence("perfil-actividad-calendario")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
