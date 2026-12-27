// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"

const prize = vi.fn()
vi.mock("@/hooks/usePrizeDistribution", () => ({ usePrizeDistribution: () => prize() }))

import TournamentIndicators, { tournamentTimer } from "./index"
import { getEventConfig } from "@/constants/events"

const cfg = getEventConfig() // [2026-11-23, 2026-12-01) hora de Chile
const at = (iso: string) => Date.parse(iso)

describe("RF-03 indicadores del torneo en la barra superior", () => {
  beforeEach(() => {
    prize.mockReturnValue({ distribution: { total: 75_000 }, basis: "calculated", loading: false })
    vi.stubGlobal("fetch", vi.fn())
    vi.useFakeTimers()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it.each([
    ["2026-11-05T19:41:00-03:00", "before", "17d 04h 19m"],
    ["2026-11-22T23:59:30-03:00", "before", "< 1 min"],
    ["2026-11-23T00:00:00-03:00", "active", "8d 00h 00m"],
    ["2026-11-30T22:55:00-03:00", "active", "0d 01h 05m"],
    ["2026-12-01T00:00:00-03:00", "finished", "Finalizado"],
  ])("%s → %s %s", (iso, phase, text) => expect(tournamentTimer(at(iso), cfg)).toEqual({ phase, text }))

  it("pozo enlaza a Premios y distingue estimado de definitivo", () => {
    const { rerender } = render(<TournamentIndicators />)
    const link = screen.getByRole("link")
    expect(link.getAttribute("href")).toBe("/premios")
    expect(link.textContent).toBe("Pozo estimado$75.000 CLP")
    prize.mockReturnValue({ distribution: { total: 90_000 }, basis: "frozen", loading: false })
    rerender(<TournamentIndicators />)
    expect(link.textContent).toBe("Pozo$90.000 CLP")
    expect(link.title).toContain("definitivo")
  })

  it("avanza con el reloj local y cambia de fase sin consultar al servidor", () => {
    vi.setSystemTime(at("2026-11-22T23:58:30-03:00"))
    render(<TournamentIndicators />)
    expect(screen.getByTestId("tournament-timer").textContent).toBe("Comienza en0d 00h 01m")
    act(() => { vi.advanceTimersByTime(120_000) })
    expect(screen.getByTestId("tournament-timer").textContent).toBe("Termina en7d 23h 59m")
    expect(fetch).not.toHaveBeenCalled()
  })
})
