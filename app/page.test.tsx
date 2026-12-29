// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"

vi.mock("@/hooks/useSharedQueries", () => ({
  useLeaderboardQuery: () => ({ data: [] }),
  // RF-C6-15: el pozo usa el cierre informado por /api/challenges (sin datos: pozo estimado).
  useChallengesQuery: () => ({ data: undefined }),
  useTwitchLiveQuery: () => ({ data: undefined }),
  useLiveGamesQuery: () => ({ data: { games: [] } }),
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
    // Ciclo 9 (dashboard): encabezado de la tarjeta + el módulo de streams (o su reserva mientras carga).
    const children = Array.from(hero?.children ?? [])
    expect(children).toHaveLength(2)
    expect(children[0].matches(".sg-home-streams-head")).toBe(true)
    expect(children[1].matches('.hs-placeholder, [data-testid="home-streams"]')).toBe(true)
    expect(screen.queryByText(/GRANDES JUGADORES HACEN/i)).toBeNull()
    expect(screen.queryByText(/Pozo actual/i)).toBeNull()
    expect(screen.queryByText(/TU HISTORIA/i)).toBeNull()
  })

  it("dashboard: Ranking+Streams y Partidas en curso+Últimas partidas, sin las tarjetas inferiores (RF-04, ciclo 10)", async () => {
    const { container } = render(<HomePage />)
    const order = Array.from(container.querySelectorAll('[data-testid^="home-"]')).map((el) => el.getAttribute("data-testid"))
    expect(order.filter((id) => ["home-ranking", "home-streams-card", "home-recent", "home-live-matches"].includes(id!))).toEqual([
      "home-ranking", "home-streams-card", "home-live-matches", "home-recent",
    ])
    // El pozo y el contador están en la barra superior; la predicción, en Ranking.
    expect(container.querySelector(".sg-summary-card, .countdown-card")).toBeNull()
    expect(screen.queryByText(/Predicción de ganador|Pozo del torneo/)).toBeNull()
    expect(screen.queryByText("Jugadores destacados")).toBeNull() // RF-05 (ciclo 10)
    expect(await screen.findByText("Aún no hay participantes en el ranking.")).toBeTruthy()
    expect(screen.getByTestId("home-live-pill").textContent).toContain("Sin directos")
    expect(screen.queryByTestId("home-streams-expand")).toBeNull() // sin directos no se ofrece expandir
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
