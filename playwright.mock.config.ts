import { defineConfig, devices } from "@playwright/test"

/**
 * RF-89 — E2E del modo simulación (`pnpm test:e2e:mock`).
 *
 * Levanta `pnpm dev:mock` (scripts/dev-mock.mjs) en un puerto propio: datos ficticios de
 * mocks/data, sin base de datos, sin Riot ni Twitch (credenciales inertes). A diferencia de la
 * suite principal, las rutas /api NO se reemplazan en el navegador: se prueba la integración real
 * de la aplicación con la capa de simulación. Siempre headless y con un solo worker.
 *
 * No ejecutar en paralelo con `pnpm dev:mock` (ambos compilan en .next-mock/).
 */
const PORT = Number(process.env.E2E_MOCK_PORT ?? 3111)
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: "./tests/e2e-mock",
  testMatch: "**/*.spec.ts",
  outputDir: "./evidencias/test-results-mock",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "./evidencias/playwright-report-mock", open: "never" }],
    ["json", { outputFile: "./evidencias/resultados-mock.json" }],
  ],
  use: {
    baseURL: BASE_URL,
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "off",
    locale: "es-CL",
    timezoneId: "America/Santiago",
    actionTimeout: 20_000,
    navigationTimeout: 90_000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, headless: true } },
    { name: "mobile", use: { ...devices["Pixel 7"], headless: true } },
  ],
  webServer: {
    command: "node scripts/dev-mock.mjs",
    url: `${BASE_URL}/api/mock/state`,
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: "ignore",
    stderr: "pipe",
    env: { MOCK_PORT: String(PORT) },
  },
})
