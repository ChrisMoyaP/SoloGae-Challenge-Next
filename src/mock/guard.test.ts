import { describe, expect, it } from "vitest"
import { isMockServerEnabled, MOCK_CLIENT_ENABLED, mockEnabledFor } from "./guard"

/** RF-88 — El modo simulación no puede activarse en producción ni por parámetros externos. */
describe("guardia del modo simulación", () => {
  it("solo se activa con SOLOGAE_MOCK=1 en next dev (development) y fuera de Vercel", () => {
    expect(mockEnabledFor({ SOLOGAE_MOCK: "1", NODE_ENV: "development" })).toBe(true)
  })

  it("no se activa en producción aunque SOLOGAE_MOCK=1", () => {
    expect(mockEnabledFor({ SOLOGAE_MOCK: "1", NODE_ENV: "production" })).toBe(false)
    expect(mockEnabledFor({ SOLOGAE_MOCK: "1", NODE_ENV: "test" })).toBe(false)
  })

  it("no se activa en Vercel (incluidas vistas previas) aunque sea development", () => {
    expect(mockEnabledFor({ SOLOGAE_MOCK: "1", NODE_ENV: "development", VERCEL: "1" })).toBe(false)
    expect(mockEnabledFor({ SOLOGAE_MOCK: "1", NODE_ENV: "development", VERCEL_ENV: "preview" })).toBe(false)
  })

  it("exige el valor exacto '1' (no basta con definir la variable)", () => {
    for (const v of ["true", "yes", "0", "", undefined]) {
      expect(mockEnabledFor({ SOLOGAE_MOCK: v, NODE_ENV: "development" })).toBe(false)
    }
  })

  it("en el entorno de pruebas actual está desactivado (servidor y cliente)", () => {
    expect(isMockServerEnabled()).toBe(false)
    expect(MOCK_CLIENT_ENABLED).toBe(false)
  })
})
