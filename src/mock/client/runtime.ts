import { useSyncExternalStore } from "react"
import type { MockClientState } from "@/mock/server/store"

/**
 * Lectura en el navegador del estado de la simulación que el layout deja en
 * `window.__SOLOGAE_MOCK__`. La condición se escribe literal en cada uso (no importada) para que el
 * compilador la reduzca a `false` en producción y elimine este código del bundle público
 * (lo comprueba `pnpm mock:check-bundle`).
 */
declare global {
  interface Window {
    __SOLOGAE_MOCK__?: MockClientState
  }
}

const noopSubscribe = () => () => {}

export function readMockClientState(): MockClientState | null {
  if (process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_SOLOGAE_MOCK === "1" && typeof window !== "undefined") {
    return window.__SOLOGAE_MOCK__ ?? null
  }
  return null
}

/**
 * Pagos confirmados efectivos. En simulación, el valor del panel; si no, el configurado.
 * Usa useSyncExternalStore para que la hidratación no difiera del HTML del servidor.
 */
export function useConfirmedPayments(configured: number | null): number | null {
  return useSyncExternalStore(
    noopSubscribe,
    () => {
      if (!(process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_SOLOGAE_MOCK === "1")) return configured
      const state = readMockClientState()
      return state ? state.confirmedPayments : configured
    },
    () => configured,
  )
}
