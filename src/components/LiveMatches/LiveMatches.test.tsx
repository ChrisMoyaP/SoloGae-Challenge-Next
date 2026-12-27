// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { LiveGame } from "@/types/LiveGame"

const games = vi.fn()
const streams = vi.fn()
vi.mock("@/hooks/useSharedQueries", () => ({ useLiveGamesQuery: () => games(), useTwitchLiveQuery: () => ({ data: streams() }) }))

import LiveMatches, { formatElapsed, ROTATE_MS } from "./index"

const NOW = Date.parse("2027-01-20T12:00:00-03:00")
function game(id: number, tracked: Record<number, string>, over: Partial<LiveGame> = {}): LiveGame {
  return {
    gameId: id, platform: "LA2", queueId: 420, queueName: "Ranked Solo/Duo", gameLengthSeconds: 0, gameStartTime: NOW - id * 60_000,
    trackedAliases: Object.values(tracked),
    players: Array.from({ length: 10 }, (_, i) => ({
      riotId: i === 9 ? null : `Ajeno${i}#XX`, championId: i, championName: `Champ${i}`, teamId: i < 5 ? 100 : 200,
      spell1Id: 4, spell2Id: 14, isTracked: i in tracked, trackedAlias: tracked[i] ?? null,
    })),
    ...over,
  }
}
const data = (...gs: LiveGame[]) => games.mockReturnValue({ data: { games: gs } })
const shown = () => screen.getByTestId("live-match").getAttribute("aria-label")
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

describe("RF-05 carrusel de partidas en curso", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    streams.mockReturnValue({ status: "ok", streamers: [] })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it("sin partidas muestra el estado vacío", () => {
    data()
    render(<LiveMatches />)
    expect(screen.getByRole("status").textContent).toBe("No hay partidas en curso")
  })

  it("una partida: visible, sin controles; azul a la izquierda, rojo a la derecha y tiempo real", () => {
    data(game(23, { 2: "Ana" }))
    const { container } = render(<LiveMatches />)
    tick(ROTATE_MS * 3)
    expect(shown()).toBe("Partida de Ana")
    expect(screen.queryByRole("button")).toBeNull()
    expect(Array.from(container.querySelectorAll(".lm-team")).map((t) => t.getAttribute("aria-label"))).toEqual(["Equipo azul", "Equipo rojo"])
    expect(within(screen.getByRole("list", { name: "Equipo azul" })).getAllByRole("img")).toHaveLength(5)
    expect(within(screen.getByRole("list", { name: "Equipo rojo" })).getAllByRole("img")).toHaveLength(5)
    expect(container.querySelector(".lm-clock")?.textContent).toBe("23:15")
    expect(container.textContent).not.toContain("undefined")
  })

  it("dos participantes en la misma partida se destacan juntos; enlaza al que está en directo", () => {
    streams.mockReturnValue({ status: "ok", streamers: [{ alias: "Beto", platform: "kick", channelUrl: "https://kick.com/beto" }] })
    data(game(5, { 1: "Ana", 7: "Beto" }))
    const { container } = render(<LiveMatches />)
    expect(container.querySelectorAll("[data-tracked]")).toHaveLength(2)
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["https://kick.com/beto"])
  })

  it("rota cada 5 s, permite moverse y pausar", () => {
    data(game(1, { 0: "C" }), game(2, { 0: "B" }), game(3, { 0: "A" }))
    render(<LiveMatches />)
    expect(shown()).toBe("Partida de A") // la que empezó antes primero
    expect(screen.getByTestId("live-match-position").textContent).toBe("1 / 3")
    tick(ROTATE_MS)
    expect(shown()).toBe("Partida de B")
    fireEvent.click(screen.getByRole("button", { name: "Partida anterior" }))
    fireEvent.click(screen.getByRole("button", { name: "Partida anterior" }))
    expect(shown()).toBe("Partida de C")
    fireEvent.click(screen.getByRole("button", { name: "Partida siguiente" }))
    expect(shown()).toBe("Partida de A")
    fireEvent.click(screen.getByRole("button", { name: "Pausar rotación" }))
    tick(ROTATE_MS * 4)
    expect(shown()).toBe("Partida de A")
    fireEvent.click(screen.getByRole("button", { name: "Reanudar rotación" }))
    tick(ROTATE_MS)
    expect(shown()).toBe("Partida de B")
  })

  it("al terminar otra partida mantiene la visible; si termina la visible, muestra otra", () => {
    data(game(1, { 0: "C" }), game(2, { 0: "B" }), game(3, { 0: "A" }))
    const { rerender } = render(<LiveMatches />)
    tick(ROTATE_MS)
    data(game(1, { 0: "C" }), game(2, { 0: "B" }))
    rerender(<LiveMatches />)
    expect(shown()).toBe("Partida de B")
    data(game(1, { 0: "C" }))
    rerender(<LiveMatches />)
    expect(shown()).toBe("Partida de C")
  })

  it("sin hora de comienzo no inventa el tiempo", () => {
    expect(formatElapsed(0, NOW)).toBeNull()
    expect(formatElapsed(NOW - 61_000, NOW)).toBe("1:01")
  })
})
