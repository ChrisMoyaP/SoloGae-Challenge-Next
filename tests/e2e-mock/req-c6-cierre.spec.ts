import { test, expect, open } from "./fixture"

/**
 * RF-C6-14 / RF-C6-15 — Cierre del torneo de punta a punta en el modo simulación: la captura lee el
 * Riot simulado (dos lecturas iguales), la aprobación calcula y persiste los ganadores en el
 * servidor y desde ahí el ranking queda congelado.
 */
test.describe("REQ-RF-C6-14 cierre del torneo (simulación)", () => {
  test.beforeEach(async ({ sim }) => {
    await sim.reset()
  })

  test("pendiente → captura en dos lecturas → aprobación con resultados congelados", async ({ page, sim, evidence, errorLog }) => {
    await sim.scenario("closurePending")
    await open(page, "/stats")
    await expect(page.getByTestId("closure-notice")).toHaveAttribute("data-closure", "open")
    await expect(page.locator('[data-category="champion"]')).toHaveAttribute("data-outcome", "provisional")
    await evidence("01-cierre-pendiente")

    await sim.closure("capture")
    await open(page, "/stats")
    await expect(page.getByTestId("closure-notice")).toHaveAttribute("data-closure", "capturing")
    await expect(page.locator('[data-category="champion"]')).toHaveAttribute("data-outcome", "provisional")

    await sim.closure("confirm")
    await open(page, "/stats")
    await expect(page.getByTestId("closure-notice")).toHaveAttribute("data-closure", "captured")
    await expect(page.getByTestId("result-champion")).toHaveAttribute("data-outcome", "final")
    await evidence("02-rango-capturado")

    await sim.closure("approve")
    await open(page, "/ranking")
    await expect(page.getByTestId("closure-notice")).toHaveAttribute("data-closure", "approved")
    const before = await page.locator("tr.participant-row").allTextContents()
    await evidence("03-ranking-congelado")
    // Ciclo 8: el pozo y su asignación se muestran en /premios (antes en /stats).
    await open(page, "/premios")
    await expect(page.getByTestId("prize-assigned-pending")).toContainText("Asignado a ganadores definitivos")
    await evidence("04-resultados-aprobados")

    // Un cambio administrativo posterior no altera el ranking aprobado.
    const state = await (await page.request.get("/api/mock/state")).json()
    const first = state.participants.find((p: { alias: string }) => p.alias === "Aurora Boreal")
    await sim.admin({ action: "status", participantId: first.id, value: "disqualified" })
    await open(page, "/ranking")
    expect(await page.locator("tr.participant-row").allTextContents()).toEqual(before)
    expect(errorLog.pageErrors).toEqual([])
    expect(errorLog.serverErrors).toEqual([])
  })

  test("aprobar sin captura completa se rechaza con un mensaje claro", async ({ page, sim }) => {
    await sim.scenario("closurePending")
    const res = await page.request.post("/api/mock/closure", { data: { action: "approve" } })
    expect(res.status()).toBe(400)
    expect((await res.json()).error).toMatch(/Primero ejecuta la captura/)
  })
})
