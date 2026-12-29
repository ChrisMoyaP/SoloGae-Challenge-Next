import { expect, test } from "@playwright/test"

/**
 * RF-88 — Fuera de `pnpm dev:mock` el simulador no existe: el servidor E2E normal (sin
 * SOLOGAE_MOCK) responde 404 en /api/mock/* aunque se envíen parámetros o cookies que intenten
 * activarlo, y la página no incluye el panel ni el reloj simulado.
 * Usa `request` (sin los mocks de /api del navegador) para consultar al servidor real.
 */
test.describe("REQ-RF-88 simulador inaccesible fuera del modo simulación", () => {
  test("/api/mock/* responde 404 aunque se intente activar por URL o cookie", async ({ request }) => {
    for (const url of ["/api/mock/state", "/api/mock/state?mock=1&SOLOGAE_MOCK=1", "/api/mock/player?channel=sim_test"]) {
      const res = await request.get(url, { headers: { Cookie: "SOLOGAE_MOCK=1; sologae_mock=1" } })
      expect(res.status(), url).toBe(404)
    }
    const res = await request.post("/api/mock/reset", { data: {}, headers: { Cookie: "SOLOGAE_MOCK=1" } })
    expect(res.status()).toBe(404)
  })

  test("el HTML no contiene el reloj ni el panel de simulación", async ({ request }) => {
    const html = await (await request.get("/?mock=1", { headers: { Cookie: "SOLOGAE_MOCK=1" } })).text()
    expect(html).not.toContain("sologae-mock-clock")
    expect(html).not.toContain("__SOLOGAE_MOCK__")
    expect(html).not.toContain("MODO SIMULACIÓN")
  })
})
