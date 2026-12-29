import { defineConfig, devices } from "@playwright/test"

/**
 * RF-101 — E2E del modo DEMO (`pnpm test:e2e:demo`, requiere antes `pnpm demo:build`).
 *
 * Sirve el build de producción con DEMO_MODE=true (scripts/demo-local.mjs) en un puerto propio.
 * Sin credenciales de Twitch, para un resultado determinista (estado "no verificado"); la consulta
 * real del canal flyypy se prueba aparte. El navegador no sale a internet (se bloquea en la prueba).
 * Siempre headless y con un solo worker.
 */
const PORT = Number(process.env.E2E_DEMO_PORT ?? 3112)
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: "./tests/e2e-demo",
  testMatch: "**/*.spec.ts",
  outputDir: "./evidencias/test-results-demo",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { outputFolder: "./evidencias/playwright-report-demo", open: "never" }]],
  use: {
    baseURL: BASE_URL,
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "off",
    locale: "es-CL",
    timezoneId: "America/Santiago",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, headless: true } },
    { name: "mobile", use: { ...devices["Pixel 7"], headless: true } },
  ],
  webServer: {
    command: "node scripts/demo-local.mjs start",
    url: `${BASE_URL}/api/leaderboard`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
    env: { DEMO_PORT: String(PORT), TWITCH_CLIENT_ID: "", TWITCH_CLIENT_SECRET: "" },
  },
})
