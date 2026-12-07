import { installSimulatedClock } from "@/mock/clock"
import { installMockFetch } from "./fetchInterceptor"
import { clockOffset, world } from "./store"

/** Instala el reloj simulado y el `fetch` simulado en el servidor (solo modo simulación). */
export function registerMockServer() {
  world()
  installSimulatedClock(() => clockOffset())
  installMockFetch()
  console.log("[modo simulación] Activo: datos ficticios de mocks/data, sin conexiones externas.")
}
