import type { NextConfig } from "next"
import { readFileSync } from "node:fs"
import path from "node:path"

/**
 * Modo simulación (`pnpm dev:mock`, RF-84/88): carpeta de compilación separada y caché de Next
 * desactivada. Solo con SOLOGAE_MOCK=1; la activación real se decide en src/mock/guard.ts.
 */
const mockMode = process.env.SOLOGAE_MOCK === "1" && process.env.NODE_ENV !== "production"

/**
 * RF-101 — Modo DEMO (DEMO_MODE=true en el build y en la ejecución, p. ej. un proyecto de Vercel
 * aparte). Solo en ese build:
 *  - El periodo del evento es el de los datos ficticios (mocks/data/event.json). Las fechas
 *    oficiales no se tocan: viven en las variables del proyecto real.
 *  - Los JSON de mocks/data se incluyen en las funciones del servidor (no en /public: no son
 *    descargables). Si faltan, la DEMO falla; nunca usa otra fuente.
 *  - Cabecera X-Robots-Tag: noindex en todo el sitio.
 *  - Ciclo 7 (RF-C7-05): el pozo de la DEMO se calcula en el servidor con los participantes
 *    confirmados ficticios (ya no existe NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS ni payments.json).
 * Sin DEMO_MODE nada de esto se aplica.
 */
const demoMode = process.env.DEMO_MODE === "true"
if (demoMode) {
  const dataDir = path.join(process.cwd(), "mocks", "data")
  const demoEvent = JSON.parse(readFileSync(path.join(dataDir, "event.json"), "utf8")) as { start: string; end: string }
  process.env.NEXT_PUBLIC_EVENT_NAME = "SoloGae 2 · Demo"
  process.env.NEXT_PUBLIC_EVENT_START = demoEvent.start
  process.env.NEXT_PUBLIC_EVENT_END = demoEvent.end
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Sin DEMO, los datos ficticios se excluyen explícitamente del artefacto del servidor (el trazado
  // de archivos los detectaba por la lectura del modo simulación, aunque nunca se usaran).
  ...(demoMode
    ? { outputFileTracingIncludes: { "**": ["./mocks/data/*.json"] } }
    : { outputFileTracingExcludes: { "**": ["./mocks/**/*"] } }),
  // DEMO local (scripts/demo-local.mjs): carpeta propia. En Vercel no se define (usa .next).
  ...(demoMode && process.env.SOLOGAE_DEMO_DIST === ".next-demo" ? { distDir: ".next-demo" } : {}),
  // Ciclo 9: revisión local con datos reales (scripts/review-local.mjs): carpeta propia.
  ...(process.env.SOLOGAE_REVIEW_DIST === ".next-review" ? { distDir: ".next-review" } : {}),
  ...(mockMode
    ? {
        distDir: ".next-mock",
        cacheHandler: path.resolve(process.cwd(), "scripts/mock/noop-cache-handler.cjs"),
        cacheMaxMemorySize: 0,
      }
    : {}),
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "ddragon.leagueoflegends.com",
      },
      {
        protocol: "https",
        hostname: "raw.communitydragon.org",
      },
      {
        protocol: "https",
        hostname: "static-cdn.jtvnw.net",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // Permite ser embebido en iframe (ej. extensibilidad Twitch / overlays)
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors *",
          },
          ...(demoMode ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : []),
        ],
      },
    ]
  },
}

export default nextConfig
