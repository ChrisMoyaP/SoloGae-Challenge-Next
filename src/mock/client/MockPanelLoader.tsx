"use client"

import dynamic from "next/dynamic"

/**
 * Carga el panel de simulación solo en `pnpm dev:mock`. La condición va escrita aquí de forma
 * literal (NODE_ENV primero) para que el compilador la resuelva como `false` en producción y no
 * genere siquiera el chunk del panel.
 */
const Panel =
  process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_SOLOGAE_MOCK === "1"
    ? dynamic(() => import("./MockPanel"), { ssr: false })
    : null

export default function MockPanelLoader() {
  return Panel ? <Panel /> : null
}
