import { clockBootstrapScript } from "@/mock/clock"

/**
 * Servidor (solo modo simulación): instala el reloj simulado en el navegador antes de la
 * hidratación y deja el estado de la simulación en window.__SOLOGAE_MOCK__.
 */
export default async function MockHead() {
  const store = await import("@/mock/server/store")
  const script = clockBootstrapScript(store.clockOffset(), store.clientState())
  return <script id="sologae-mock-clock" dangerouslySetInnerHTML={{ __html: script }} />
}
