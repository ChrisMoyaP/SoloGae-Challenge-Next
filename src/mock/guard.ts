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
