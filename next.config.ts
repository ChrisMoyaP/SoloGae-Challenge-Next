import type { NextConfig } from "next"
import path from "node:path"

/**
 * Modo simulación (`pnpm dev:mock`, RF-84/88): carpeta de compilación separada y caché de Next
 * desactivada. Solo con SOLOGAE_MOCK=1; la activación real se decide en src/mock/guard.ts.
 */
const mockMode = process.env.SOLOGAE_MOCK === "1" && process.env.NODE_ENV !== "production"

const nextConfig: NextConfig = {
  reactStrictMode: true,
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
        ],
      },
    ]
  },
}

export default nextConfig
