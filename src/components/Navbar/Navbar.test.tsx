// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render as rtlRender, screen, cleanup } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactElement } from "react"

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}))

import Navbar from "./index"

// RF-73: la Navbar usa la consulta compartida de transmisiones (React Query).
function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return rtlRender(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

describe("Navbar (RF-03: sitio público sin login)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ streamers: [] }) }),
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("no renderiza los botones de Iniciar sesión ni Regístrate", () => {
    render(<Navbar />)
    expect(screen.queryByText(/iniciar sesi[oó]n/i)).toBeNull()
    expect(screen.queryByText(/reg[ií]strate/i)).toBeNull()
    expect(screen.queryByRole("status")).toBeNull()
  })

  it("mantiene la navegación pública en escritorio y móvil", () => {
    render(<Navbar />)
    const desktop = screen.getByRole("navigation", { name: "Navegación principal" })
    const mobile = screen.getByRole("navigation", { name: "Navegación móvil" })
    for (const nav of [desktop, mobile]) {
      const hrefs = Array.from(nav.querySelectorAll("a")).map((a) => a.getAttribute("href"))
      // Torneos (/live) oculto temporalmente vía FEATURES.tournamentsPage
      expect(hrefs).toEqual(["/", "/ranking", "/stats", "/premios", "/reglamento"])
    }
    expect(screen.queryByText("Torneos")).toBeNull()
    expect(screen.getByRole("button", { name: "Buscar jugador" })).toBeDefined()
  })

  it("Ciclo 8: sin «Comunidad» ni contador de directos en escritorio y móvil", () => {
    render(<Navbar />)
    expect(screen.queryByText(/comunidad/i)).toBeNull()
    expect(screen.queryByText(/^Streams/)).toBeNull()
    for (const name of ["Navegación principal", "Navegación móvil"]) {
      expect(screen.getByRole("navigation", { name }).querySelectorAll("button")).toHaveLength(0)
    }
  })
})
