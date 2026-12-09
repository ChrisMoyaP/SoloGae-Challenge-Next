import { installSimulatedClock } from "@/mock/clock"
import { installMockFetch } from "./fetchInterceptor"
import { clockOffset, world } from "./store"
import { isDemoMode } from "@/mock/guard"

/** Instala el reloj simulado y el `fetch` simulado en el servidor (solo modo simulación). */
export function registerMockServer() {
  world()
  installSimulatedClock(() => clockOffset())
  installMockFetch()
  console.log(
    isDemoMode()
      ? "[modo DEMO] Activo: datos ficticios de solo lectura; Riot y bases de datos bloqueadas; Twitch solo para el canal de la demo."
      : "[modo simulación] Activo: datos ficticios de mocks/data, sin conexiones externas.",
  )
}
