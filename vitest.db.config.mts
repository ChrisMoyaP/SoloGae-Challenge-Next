import { defineConfig } from "vitest/config"
import react from "@vitejs/plugin-react"
import path from "path"

/**
 * RF-64 — Pruebas de integración REALES contra la rama Neon `testing` (`pnpm test:db`).
 *
 * - Solo se conectan si E2E_DATABASE_URL está definida Y el destino se verifica
 *   (tests/db/setup.ts → scripts/testing-db/connection.mjs). Si la verificación falla, la
 *   suite aborta; sin la variable, las pruebas se omiten.
 * - Secuenciales (un archivo a la vez) para no competir por los mismos datos ficticios.
 * - Periodo del torneo FICTICIO de pruebas, distinto del real.
 */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  test: {
    environment: "node",
    globals: true,
    include: ["tests/db/**/*.db.test.ts"],
    setupFiles: ["tests/db/setup.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      NEXT_PUBLIC_EVENT_NAME: "SoloGae DB Test",
      NEXT_PUBLIC_EVENT_START: "2026-11-23T00:00:00-03:00",
      NEXT_PUBLIC_EVENT_END: "2026-12-01T00:00:00-03:00",
      RIOT_API_KEY: "RGAPI-db-test-mock",
      SNAPSHOT_SECRET: "db-test-snapshot-secret",
      CRON_SECRET: "db-test-cron-secret",
      TWITCH_CLIENT_ID: "db-test-twitch-id",
      TWITCH_CLIENT_SECRET: "db-test-twitch-secret",
    },
  },
})
