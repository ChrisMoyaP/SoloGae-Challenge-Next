// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import TrendCell from "./TrendCell"

describe("RF-01 celda de tendencia", () => {
  afterEach(cleanup)

  it.each([
    [35, "↑ +35 LP", "trend-up"],
    [-12, "↓ -12 LP", "trend-down"],
    [0, "0 LP", "trend-neutral"],
    [null, "—", "trend-neutral"],
  ])("%s → %s", (delta, text, tone) => {
    render(<TrendCell delta={delta} since={null} />)
    expect(screen.getByText(text).className).toBe(tone)
  })

  it("explica el período con la hora real de la lectura y no abre el detalle de la fila", () => {
    const onRow = vi.fn()
    render(<div onClick={onRow}><TrendCell delta={35} since="2027-01-19T15:02:00.000Z" /></div>)
    fireEvent.click(screen.getByRole("button", { name: "Tendencia: 35 LP en las últimas 24 horas" }))
    expect(screen.getByRole("tooltip").textContent).toContain("desde la lectura del 19 ene., 12:02 (hora de Chile)")
    expect(onRow).not.toHaveBeenCalled()
  })
})
