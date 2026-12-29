import { test, expect, relevantErrors } from "./fixtures/test"
import { analyzeParticipantCsv } from "@/lib/participantImport"

/**
 * RF-04 — Importador CSV. La API se simula en el navegador (no hay base de datos de
 * pruebas): la vista previa se calcula con la misma lógica pura que usa el servidor.
 */
const CSV = [
  "riot_id,alias,region,twitch,cuenta_principal,estado",
  "MockUno#LAS1,Jugador Uno,LAS,canal_uno,si,activo",
  "MockDos#EUW,Jugador Dos,EUW,,no,activo",
  "MockDos#EUW,Repetido,EUW,,no,activo",
  "MockTres#KR1,Jugador Tres,MARTE,,no,activo",
  "MockAlfa#E2E,Ya inscrito,LAS,,si,activo",
].join("\n")

test.describe("REQ-RF-04 importador CSV de participantes", () => {
  test("vista previa, errores por fila y confirmación explícita", async ({ page, evidence, errorLog }) => {
    const calls: { mode: string; auth: string | null; confirm?: boolean }[] = []
    await page.route("**/api/admin/participants/import", async (route) => {
      const body = route.request().postDataJSON() as { csv: string; mode: string; confirm?: boolean; importId?: string }
      calls.push({ mode: body.mode, auth: route.request().headers()["authorization"] ?? null, confirm: body.confirm })
      if (route.request().headers()["authorization"] !== "Bearer clave-e2e") {
        return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "Unauthorized" }) })
      }
      const analysis = analyzeParticipantCsv(body.csv, [{ gameName: "mockalfa", tagLine: "e2e", puuid: null }])
      if (!analysis.ok) {
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: analysis.error }) })
      }
      if (body.mode === "preview") {
        return route.fulfill({
          status: 200, contentType: "application/json",
          body: JSON.stringify({ mode: "preview", importId: "e2e-hash", rows: analysis.rows, summary: analysis.summary, warnings: analysis.warnings, verifiedRiot: false }),
        })
      }
      return route.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({ mode: "commit", imported: analysis.summary.valid, skipped: 0, rejected: analysis.summary.invalid, errors: [], summary: analysis.summary, warnings: [] }),
      })
    })

    await page.goto("/admin/importar-participantes")
    await expect(page.getByRole("heading", { name: "Importar participantes" })).toBeVisible()
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/)
    await evidence("importador-inicial")

    await page.getByPlaceholder("Clave exclusiva de importación").fill("clave-e2e")
    await page.locator("textarea").fill(CSV)
    await page.getByRole("button", { name: "Previsualizar" }).click()

    const preview = page.getByRole("region", { name: "Vista previa" })
    await expect(preview).toBeVisible()
    await expect(preview).toContainText("MockUno#LAS1")
    await expect(preview).toContainText(/MARTE/)
    await preview.scrollIntoViewIfNeeded()
    await evidence("importador-vista-previa")

    const confirmBtn = page.getByRole("button", { name: /Confirmar importación \(2\)/ })
    await expect(confirmBtn).toBeDisabled()
    await preview.getByRole("checkbox").check()
    await expect(confirmBtn).toBeEnabled()
    await confirmBtn.click()

    await expect(page.getByRole("status").filter({ hasText: "Importación finalizada" })).toBeVisible()
    await evidence("importador-resultado")

    expect(calls.map((c) => c.mode)).toEqual(["preview", "commit"])
    expect(calls[1].confirm).toBe(true)
    // La clave no se persiste en el navegador.
    expect(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).not.toContain("clave-e2e")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("clave incorrecta: muestra error sin datos", async ({ page, evidence, errorLog }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Basta con verificarlo en un proyecto")
    await page.route("**/api/admin/participants/import", (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "Unauthorized" }) }),
    )
    await page.goto("/admin/importar-participantes")
    await page.getByPlaceholder("Clave exclusiva de importación").fill("incorrecta")
    await page.locator("textarea").fill(CSV)
    await page.getByRole("button", { name: "Previsualizar" }).click()
    await expect(page.getByRole("region", { name: "Vista previa" })).toHaveCount(0)
    await expect(page.locator(".pimp")).toContainText(/clave|autoriz/i)
    await evidence("importador-no-autorizado")
    expect(errorLog.pageErrors).toEqual([])
  })

  test("el endpoint real exige autorización (sin tocar la base)", async ({ request }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Basta con verificarlo en un proyecto")
    const res = await request.post("/api/admin/participants/import", { data: { csv: CSV, mode: "preview" } })
    expect(res.status()).toBe(401)
  })
})
