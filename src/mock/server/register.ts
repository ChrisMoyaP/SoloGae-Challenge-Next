import { installSimulatedClock } from "@/mock/clock"
import { installMockFetch } from "./fetchInterceptor"
import { clockOffset, world } from "./store"
import { isDemoMode } from "@/mock/guard"

/**
 * El compilador de Next comparte proceso y `Date` con el servidor: con la hora simulada, retroceder el reloj
 * ("Próximamente") hacía que viera archivos "cambiados en el futuro" y recompilara sin fin. Usa la hora real.
 */
function calledByBundler(): boolean {
  const limit = Error.stackTraceLimit
  Error.stackTraceLimit = 6
  const stack = new Error().stack ?? ""
  Error.stackTraceLimit = limit
  return /[\\/]compiled[\\/](webpack|watchpack)[\\/]/.test(stack)
}

/** Instala el reloj simulado y el `fetch` simulado en el servidor (solo modo simulación). */
export function registerMockServer() {
  world()
  installSimulatedClock(isDemoMode() ? () => clockOffset() : () => (calledByBundler() ? 0 : clockOffset()))
  installMockFetch()
  console.log(
    isDemoMode()
      ? "[modo DEMO] Activo: datos ficticios de solo lectura; Riot y bases de datos bloqueadas; Twitch solo para el canal de la demo."
      : "[modo simulación] Activo: datos ficticios de mocks/data, sin conexiones externas.",
  )
}
