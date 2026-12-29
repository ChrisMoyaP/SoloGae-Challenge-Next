/**
 * Arranque del servidor de Next.js. Solo actúa en el modo simulación (RF-84/88): instala el reloj
 * simulado y el `fetch` que responde Riot/Twitch con datos ficticios y bloquea el resto de hosts.
 * Fuera de `pnpm dev:mock` no hace nada. El bloque condicional por NEXT_RUNTIME evita que el
 * código de Node (fs) llegue a la compilación edge.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { isMockDataEnabled } = await import("@/mock/guard")
    // Simulación local (pnpm dev:mock) o DEMO (RF-101, DEMO_MODE=true).
    if (isMockDataEnabled()) {
      const { registerMockServer } = await import("@/mock/server/register")
      registerMockServer()
    }
  }
}
