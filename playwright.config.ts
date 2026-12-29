import { defineConfig, devices } from "@playwright/test"

/**
 * Configuración E2E de SoloGae.
 *
 * Aislamiento (ver docs/REGLAS_DESARROLLO.md §Pruebas):
 * - El servidor de pruebas se levanta SIEMPRE nuevo (reuseExistingServer: false) en un
 *   puerto propio, para no reutilizar un `pnpm dev` conectado a producción.
 * - Las variables del entorno de pruebas tienen prioridad sobre `.env.local` (Next.js no
 *   sobrescribe variables ya definidas en process.env). DATABASE_URL apunta a un host
 *   `.invalid` (RFC 2606, nunca resuelve) y las claves de Riot/Twitch son ficticias:
 *   el servidor de pruebas no puede alcanzar la base de datos de producción ni usar
 *   credenciales reales.
 * - En el navegador, todas las llamadas a /api/* se responden con mocks
 *   (tests/e2e/fixtures/test.ts) y el tráfico externo no permitido se bloquea.
 */

const PORT = Number(process.env.E2E_PORT ?? 3100)
const BASE_URL = `http://127.0.0.1:${PORT}`

export const BLOCKED_DATABASE_URL = "postgresql://e2e_blocked:e2e_blocked@sologae-e2e-blocked.invalid/sologae_e2e"

/** Entorno inerte para el servidor Next.js de pruebas. Sin credenciales reales. */
export const E2E_SERVER_ENV: Record<string, string> = {
  SOLOGAE_E2E: "1",
  NEXT_TELEMETRY_DISABLED: "1",
  // Solo una base EXCLUSIVA de pruebas (E2E_DATABASE_URL) o el destino bloqueado. Nunca producción.
  DATABASE_URL: process.env.E2E_DATABASE_URL || BLOCKED_DATABASE_URL,
  RIOT_API_KEY: "RGAPI-e2e-mock-key",
  TWITCH_CLIENT_ID: "e2e-mock-client-id",
  TWITCH_CLIENT_SECRET: "e2e-mock-client-secret",
  SNAPSHOT_SECRET: "e2e-mock-snapshot-secret",
  CRON_SECRET: "e2e-mock-cron-secret",
  // RF-104: sin envío de correos en E2E aunque .env.local tuviera configuración real.
  CONTACT_ENABLED: "false",
  CONTACT_TO_EMAIL: "",
  CONTACT_FROM_EMAIL: "",
  RESEND_API_KEY: "",
  NEXT_PUBLIC_EVENT_NAME: "SoloGae E2E",
  NEXT_PUBLIC_EVENT_START: "2026-11-23T00:00:00-03:00",
  NEXT_PUBLIC_EVENT_END: "2026-12-01T00:00:00-03:00",
}

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/global-setup.ts",
  outputDir: "./evidencias/test-results",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "./evidencias/playwright-report", open: "never" }],
    ["json", { outputFile: "./evidencias/resultados.json" }],
  ],
  use: {
    baseURL: BASE_URL,
    headless: true,
    screenshot: "on",
    trace: "retain-on-failure",
    video: "off",
    locale: "es-CL",
    timezoneId: "America/Santiago",
    actionTimeout: 15_000,
    navigationTimeout: 45_000,
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        headless: true,
      },
    },
    {
      name: "mobile",
      use: {
        // Pixel 7 usa motor Chromium: no requiere instalar WebKit.
        ...devices["Pixel 7"],
        headless: true,
      },
    },
  ],
  webServer: {
    command: `pnpm exec next dev --port ${PORT} --hostname 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
    env: E2E_SERVER_ENV,
  },
})
