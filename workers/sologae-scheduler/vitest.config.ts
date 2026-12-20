import { defineConfig } from "vitest/config"

// Pruebas unitarias del handler con `fetch` simulado (entorno Node). Se eligió este enfoque en vez de
// @cloudflare/vitest-pool-workers porque el Worker no usa bindings (KV, D1, etc.), el pool de
// Miniflare agrega una dependencia pesada (workerd) con problemas conocidos en Windows, y las
// pruebas no deben abrir red real. Ver docs/CLOUDFLARE_SCHEDULER.md §4.
export default defineConfig({
  test: { environment: "node", include: ["src/**/*.test.ts"] },
})
