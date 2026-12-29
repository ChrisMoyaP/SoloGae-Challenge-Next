import { mkdirSync } from "node:fs"
import path from "node:path"
import { expect, test, type Page } from "@playwright/test"

/** RF-101 — Navegación del sitio DEMO (build de producción con DEMO_MODE=true). */
test.describe.configure({ mode: "serial" })

async function openOffline(page: Page, url: string) {
  // El navegador no sale a internet: solo el propio sitio (reproductor e imágenes externas se cortan).
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort())
  await page.goto(url, { waitUntil: "domcontentloaded" })
  await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {})
}

async function shot(page: Page, name: string) {
  const dir = path.join("evidencias", "capturas", "RF-101", test.info().project.name)
  mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true })
}

test.describe("REQ-RF-101 modo DEMO", () => {
  test("Inicio: indicador DEMO, noindex, sin panel de simulación y reproductor oficial de flyypy", async ({ page }) => {
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    await openOffline(page, "/")
    await expect(page.getByTestId("demo-badge")).toHaveText("DEMO · Datos de prueba")
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/)
    await expect(page.getByText("MODO SIMULACIÓN")).toHaveCount(0)

    // Reloj de la demo: día 20 del torneo ficticio (3 de febrero de 2027, hora de Chile).
    const day = await page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date()))
    expect(day).toBe("2027-02-03")

    const streams = page.getByTestId("home-streams")
    await expect(streams).toHaveAttribute("data-state", "unverified")
    await expect(streams.getByTestId("stream-unverified")).toBeVisible()
    await expect(streams.getByText("EN DIRECTO")).toHaveCount(0)
    await expect(streams.locator(".hs-info-name")).toHaveText("Flyypy Peladito")
    const iframe = streams.locator("iframe")
    await expect(iframe).toHaveAttribute("data-channel", "flyypy")
    const src = new URL((await iframe.getAttribute("src"))!)
    expect(src.origin).toBe("https://player.twitch.tv")
    expect(src.searchParams.get("channel")).toBe("flyypy")
    expect(src.searchParams.get("muted")).toBe("true")
    expect(src.searchParams.get("autoplay")).toBe("true")
    expect(src.searchParams.getAll("parent")).toContain("localhost")
    const box = (await iframe.boundingBox())!
    expect(box.width / box.height).toBeCloseTo(16 / 9, 1)
    // Sin streams ficticios: solo un canal en la lista.
    await expect(streams.locator(".hs-item")).toHaveCount(1)
    await shot(page, "01-inicio")
    expect(errors).toEqual([])
  })

  test("Ranking, desafíos y perfil de Flyypy con datos ficticios", async ({ page }) => {
    await openOffline(page, "/ranking")
    await expect(page.getByText("Flyypy Peladito").first()).toBeVisible()
    await shot(page, "02-ranking")
    await openOffline(page, "/stats")
    await expect(page.locator("[data-category]")).toHaveCount(6)
    await expect(page.getByText("Provisional").first()).toBeVisible()
    await shot(page, "03-desafios")
    await openOffline(page, "/player/Flyypy~6969")
    await expect(page.getByText("Flyypy Peladito").first()).toBeVisible()
    await page.getByRole("button", { name: "Estadísticas", exact: true }).click()
    await expect(page.getByTestId("performance-history")).toBeVisible()
    await expect(page.getByTestId("sync-status")).toBeVisible()
    await shot(page, "04-perfil-flyypy")
    for (const url of ["/reglamento", "/terminos-y-condiciones", "/politica-de-privacidad"]) {
      expect((await page.goto(url))?.status(), url).toBe(200)
    }
  })

  test("solo lectura: administración, procesos, simulador y escrituras bloqueados", async ({ request }) => {
    const cases: [string, string, number][] = [
      ["get", "/api/setup", 403],
      ["get", "/api/snapshot", 403],
      ["get", "/api/ingest-matches", 403],
      ["post", "/api/admin/participants/import", 403],
      ["get", "/api/mock/state", 404],
      ["post", "/api/mock/admin", 403],
      ["post", "/api/leaderboard", 403],
      ["get", "/admin/importar-participantes", 404],
      ["get", "/mocks/data/participants.json", 404],
    ]
    for (const [method, url, status] of cases) {
      const res = method === "get" ? await request.get(url) : await request.post(url, { data: {} })
      expect(res.status(), `${method.toUpperCase()} ${url}`).toBe(status)
    }
    const home = await request.get("/")
    expect(home.headers()["x-robots-tag"]).toBe("noindex, nofollow")
  })
})
