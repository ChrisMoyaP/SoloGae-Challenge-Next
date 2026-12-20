// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"

vi.mock("@/hooks/useSharedQueries", () => ({
  useLeaderboardQuery: () => ({ data: [] }),
  usePredictionQuery: () => ({ data: [] }),
  // RF-C6-15: el pozo usa el cierre informado por /api/challenges (sin datos: pozo estimado).
  useChallengesQuery: () => ({ data: undefined }),
}))

import HomePage from "./page"

describe("HomePage CTAs (RF-03)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ matches: [] }) }))
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("no ofrece registro ni inicio de sesión", () => {
    render(<HomePage />)
    expect(screen.queryByText(/[úu]nete ahora/i)).toBeNull()
    expect(screen.queryByText(/reg[ií]strate|iniciar sesi[oó]n/i)).toBeNull()
  })

  it("mantiene oculto el contenido original del banner; el contenedor solo aloja las transmisiones (RF-73)", () => {
    const { container } = render(<HomePage />)
    const hero = container.querySelector("section.sg-hero")
    expect(hero).not.toBeNull()
    expect(hero?.classList.contains("sg-hero--streams")).toBe(true)
    // Único hijo: el módulo de streams (o su reserva de espacio mientras carga).
    expect(Array.from(hero?.children ?? []).every((el) => el.matches('.hs-placeholder, [data-testid="home-streams"]'))).toBe(true)
    expect(hero?.childElementCount).toBe(1)
    expect(screen.queryByText(/GRANDES JUGADORES HACEN/i)).toBeNull()
    expect(screen.queryByText(/Pozo actual/i)).toBeNull()
    expect(screen.queryByText(/TU HISTORIA/i)).toBeNull()
  })

  it("no ofrece enlaces a Torneos (/live)", () => {
    const { container } = render(<HomePage />)
    expect(screen.queryByRole("link", { name: "Ver torneos" })).toBeNull()
    expect(container.querySelector('a[href="/live"]')).toBeNull()
  })

  it("no renderiza el banner 'Una comunidad que nunca se detiene' ni su botón", () => {
    const { container } = render(<HomePage />)
    expect(screen.queryByText(/UNA COMUNIDAD QUE NUNCA SE DETIENE/i)).toBeNull()
    expect(screen.queryByText(/Juega\. Compite\. Evoluciona/)).toBeNull()
    expect(container.querySelector(".sg-community-banner")).toBeNull()
  })
})
