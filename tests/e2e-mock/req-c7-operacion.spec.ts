import type { Page } from "@playwright/test"
import { test, expect, open } from "./fixture"

/** Despliega el panel de simulación (minimizado por defecto) y lo devuelve. */
async function openPanel(page: Page) {
  const panel = page.getByTestId("mock-panel")
  const badge = panel.getByTestId("mock-badge")
  await expect(badge).toBeVisible()
  if ((await badge.getAttribute("aria-expanded")) !== "true") await badge.click()
  await expect(panel.locator(".mockp-body")).toBeVisible()
  return panel
}

/**
 * Abre una sección del panel. Cada acción del panel recarga la página (para que el sitio refleje el
 * cambio), lo que cierra los <details>: hay que volver a abrirlos después de cada acción.
 */
/** Pulsa un botón del panel y espera la recarga que provoca. */
async function clickAndReload(page: Page, button: ReturnType<Page["getByRole"]>) {
  await Promise.all([page.waitForEvent("load", { timeout: 60_000 }), button.click()])
}

async function openSection(page: Page, testId: string) {
  const panel = await openPanel(page)
  const section = panel.getByTestId(testId)
  if ((await section.getAttribute("open")) === null) await section.locator("summary").click()
  return section
}

/**
 * Ciclo 7 — Operación automática en el modo simulación (lógica real sobre Riot simulado y memoria):
 * trabajos programados, fallas de Riot, lease, línea base y pozo congelado. /api/jobs responde 403
 * en simulación; los trabajos se ejecutan desde el panel (POST /api/mock/ops).
 */
type OpsState = {
  ops: { jobs: { job: string; lease: { held: boolean }; lastRun: { status: string; errorCode: string | null } | null }[]; pool: { status: string; participants: number } }
  baseline: { approved: boolean; counts: Record<string, number>; participants: { gameName: string; status: string }[] }
  participants: { id: string; gameName: string; competitionStatus: string }[]
}

test.describe("REQ-RF-C7-08 operación automática (simulación)", () => {
  test.beforeEach(async ({ sim }) => {
    await sim.reset()
    await sim.scenario("opsStart")
  })

  test("panel: trabajos programados, capturas y fallas de Riot", async ({ page, sim, evidence, errorLog }) => {
    await open(page, "/stats")
    let ops = await openSection(page, "mock-ops")
    await clickAndReload(page, ops.getByRole("button", { name: "Ejecutar snapshot" }))
    ops = await openSection(page, "mock-ops")
    await expect(ops.getByTestId("mock-job-snapshot")).toContainText(/éxito|incompleta/)
    await expect(ops.getByTestId("mock-captures")).toContainText("Capturas por franja")
    await clickAndReload(page, ops.getByRole("button", { name: "Ejecutar ingesta" }))
    ops = await openSection(page, "mock-ops")
    await expect(ops.getByTestId("mock-job-ingest")).toContainText("éxito")
    await evidence("01-trabajos-programados")

    await sim.ops({ action: "fault", value: "key_expired" })
    await sim.ops({ action: "run", job: "ingest" })
    await sim.ops({ action: "run", job: "ingest" })
    await open(page, "/stats")
    ops = await openSection(page, "mock-ops")
    await expect(ops.getByTestId("mock-job-ingest")).toContainText("riot_key_invalid")
    await expect(ops.getByTestId("mock-alert").first()).toContainText("riot:key_invalid")
    await evidence("02-clave-expirada-alerta")
    expect(errorLog.pageErrors).toEqual([])
  })

  test("lease ocupado y lease expirado", async ({ page, sim }) => {
    await sim.ops({ action: "holdLease", job: "ingest" })
    const busy = await page.request.post("/api/mock/ops", { data: { action: "run", job: "ingest" } })
    expect(busy.status()).toBe(400)
    expect((await busy.json()).error).toMatch(/Lease ocupado/)
    await sim.ops({ action: "expireLease", job: "ingest" })
    await sim.ops({ action: "run", job: "ingest" })
    const state = (await (await page.request.get("/api/mock/state")).json()) as OpsState
    expect(state.ops.jobs.find((j) => j.job === "ingest")?.lastRun?.status).toBe("success")
  })

  test("línea base: pendiente → capturada/en revisión → aprobada y bloqueada", async ({ page, sim, evidence }) => {
    await open(page, "/stats")
    const panel = await openPanel(page)
    await panel.getByTestId("mock-baseline").locator("summary").click()
    await expect(panel.getByTestId("mock-baseline-status")).toContainText("Sin aprobar")
    await evidence("03-linea-base-pendiente")
    await sim.ops({ action: "run", job: "snapshot" })
    let state = (await (await page.request.get("/api/mock/state")).json()) as OpsState
    for (const p of state.baseline.participants.filter((x) => x.status !== "captured")) {
      const id = state.participants.find((x) => x.gameName === p.gameName)!.id
      await sim.ops({ action: "baselineResolve", participantId: id })
    }
    await sim.ops({ action: "baselineApprove" })
    state = (await (await page.request.get("/api/mock/state")).json()) as OpsState
    expect(state.baseline.approved).toBe(true)
    await open(page, "/stats")
    await openPanel(page)
    await panel.getByTestId("mock-baseline").locator("summary").click()
    await expect(panel.getByTestId("mock-baseline-status")).toContainText("Aprobada y bloqueada")
    await evidence("04-linea-base-aprobada")
  })

  test("pozo: calculado → congelado; un retiro posterior no lo cambia", async ({ page, sim, evidence }) => {
    await open(page, "/premios")
    await expect(page.getByTestId("prize-pool-basis")).toHaveAttribute("data-basis", "calculated")
    const panel = await openPanel(page)
    const poolSection = panel.getByTestId("mock-pool")
    await poolSection.locator("summary").click()
    await expect(poolSection.getByTestId("mock-pool-status")).toContainText("Pozo sin congelar")
    await poolSection.getByRole("button", { name: "Congelar pozo" }).click()
    await expect(poolSection.getByTestId("mock-pool-status")).toContainText("Pozo congelado")
    await open(page, "/premios")
    await expect(page.getByTestId("prize-pool-basis")).toHaveAttribute("data-basis", "frozen")
    const total = await page.getByTestId("prize-pool-total").textContent()
    await evidence("05-pozo-congelado")

    const state = (await (await page.request.get("/api/mock/state")).json()) as OpsState
    const victim = state.participants.find((p) => p.competitionStatus === "active")!
    await sim.admin({ action: "status", participantId: victim.id, value: "withdrawn" })
    await open(page, "/premios")
    await expect(page.getByTestId("prize-pool-total")).toHaveText(total ?? "")
    await open(page, "/")
    // RF-04 (ciclo 10): el pozo de Inicio está en la barra superior.
    await expect(page.getByTestId("tournament-indicators").getByRole("link")).toHaveAttribute("title", /Pozo definitivo/)
  })

  test("/api/jobs está bloqueado en simulación (403)", async ({ page }) => {
    const res = await page.request.post("/api/jobs/ingest", { headers: { authorization: "Bearer x" } })
    expect(res.status()).toBe(403)
  })
})
