import { globSync } from "node:fs"
import { test, expect, relevantErrors } from "./fixtures/test"

/** Periodo E2E: [23-nov-2026 00:00, 1-dic-2026 00:00) hora de Chile. */
test.describe("REQ-140 Bienvenida con cuenta regresiva", () => {
  test("antes del inicio: contador, fechas y accesos, sin desborde", async ({ page, evidence, errorLog }) => {
    await page.clock.install({ time: new Date("2026-11-20T21:58:30-03:00") })
    await page.goto("/")
    const welcome = page.getByTestId("welcome")
    await expect(welcome.getByRole("heading", { level: 1 })).toHaveText("SoloGae II 2027")
    await expect(welcome).toContainText("COMIENZA EN")
    await expect(welcome.locator(".count-box .n").first()).toHaveText("02")
    await expect(welcome).toContainText("Lunes 23 de noviembre de 2026, 00:00 h")
    await expect(page.getByTestId("home-grid")).toHaveCount(0)
    await expect(page.locator(".sg-navbar, .sg-mobile-tabbar")).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    await evidence("bienvenida")
    await welcome.getByRole("link", { name: "Ver reglamento" }).click()
    await expect(page).toHaveURL(/\/reglamento$/)
    await expect(page.locator("main")).toContainText("Información general")
    await expect(page.locator(".sg-navbar, .sg-mobile-tabbar")).toHaveCount(0)
    await page.getByRole("link", { name: "Volver al contador" }).click()
    await expect(welcome).toBeVisible()
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("todas las páginas de app/ están cerradas salvo Reglamento, Premios y admin", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-11-20T21:58:30-03:00") })
    const paths = globSync("app/**/page.tsx").map((f) => f.replace(/\\/g, "/").replace(/^app|\/page\.tsx$/g, "").replace("[riotId]", "A-B") || "/")
    expect(paths.length).toBeGreaterThan(10)
    const open: string[] = []
    for (const path of [...paths, "/no-existe"]) {
      await page.goto(path)
      await expect(page.locator(".sg-navbar, .sg-mobile-tabbar"), path).toHaveCount(0)
      await expect(page.getByTestId("welcome").or(page.getByRole("link", { name: "Volver al contador" })), path).toBeVisible()
      if ((await page.getByTestId("welcome").count()) === 0) open.push(path)
      else await expect(page.locator("main"), path).toHaveCount(1)
      await expect(page.locator(".sg-footer-col").first(), path).toBeHidden()
    }
    expect(open.sort()).toEqual(["/admin/importar-participantes", "/premios", "/reglamento"])
  })

  test("Premios antes del inicio no pide datos y anuncia el pozo por confirmar", async ({ page }) => {
    const api: string[] = []
    page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/")) api.push(r.url()) })
    await page.clock.install({ time: new Date("2026-11-22T22:58:00-03:00") })
    await page.goto("/premios")
    await expect(page.getByTestId("prize-pool-total")).toHaveText("Por confirmar")
    await page.waitForLoadState("networkidle")
    expect(api).toEqual([])
  })

  test("al llegar la hora aparecen solas la página pedida y la barra", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-11-22T23:59:00-03:00") })
    await page.goto("/ranking")
    await expect(page.getByTestId("welcome")).toBeVisible()
    await page.clock.runFor(62_000)
    await expect(page.getByTestId("tournament-timer")).toBeVisible()
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/ranking/i)
    await expect(page.getByTestId("welcome")).toHaveCount(0)
  })
})
