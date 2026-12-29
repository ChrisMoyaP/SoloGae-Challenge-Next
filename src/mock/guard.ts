/**
 * RF-88 — Único punto que decide si el modo simulación está activo.
 *
 * Servidor: exige SOLOGAE_MOCK=1 **y** `next dev` (NODE_ENV=development) **y** que no sea
 * un entorno de Vercel. En `next build`/`next start` NODE_ENV es "production": imposible activar.
 * No depende de parámetros de URL, cabeceras ni cookies.
 *
 * Cliente: NEXT_PUBLIC_SOLOGAE_MOCK y NODE_ENV se reemplazan en compilación; en un build de
 * producción la condición es `false` constante y el panel/simulador se eliminan del bundle.
 * Los accesos a process.env son literales a propósito (reemplazo de Next.js).
 */
export function isMockServerEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.SOLOGAE_MOCK === "1" &&
    !process.env.VERCEL &&
    !process.env.VERCEL_ENV
  )
}

export const MOCK_CLIENT_ENABLED =
  process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_SOLOGAE_MOCK === "1"

/** Versión parametrizable para pruebas. */
export function mockEnabledFor(env: Record<string, string | undefined>): boolean {
  return env.SOLOGAE_MOCK === "1" && env.NODE_ENV === "development" && !env.VERCEL && !env.VERCEL_ENV
}

/**
 * RF-101 — Modo DEMO: despliegue de solo lectura con los datos ficticios (p. ej. en Vercel).
 * Solo la variable de servidor DEMO_MODE=true (exacta). No depende de URL, cabeceras ni cookies.
 * A diferencia de la simulación local, funciona en `next build`/`next start` y en Vercel, pero sin
 * panel, sin API del simulador y sin ninguna escritura.
 */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true"
}

/** Versión parametrizable para pruebas. */
export function demoEnabledFor(env: Record<string, string | undefined>): boolean {
  return env.DEMO_MODE === "true"
}

/** Datos ficticios (emulador SQL y `fetch` simulado) activos: simulación local o DEMO. */
export function isMockDataEnabled(): boolean {
  return isMockServerEnabled() || isDemoMode()
}
