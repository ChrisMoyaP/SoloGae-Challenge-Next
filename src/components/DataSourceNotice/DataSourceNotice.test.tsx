// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"
import { RealStreamNotice, SimulatedStatsNotice } from "./index"
import { DATA_SOURCE_NOTICES } from "@/constants/dataSource"

describe("RF-113 — indicadores de origen de datos", () => {
  afterEach(cleanup)

  it("en esta rama (producción normal) ambos indicadores están apagados", () => {
    expect(DATA_SOURCE_NOTICES).toEqual({ simulatedStats: false, realStreamWithSimulatedStats: false })
  })

  it("no renderizan nada si show es false", () => {
    const { container } = render(<><SimulatedStatsNotice show={false} /><RealStreamNotice show={false} /></>)
    expect(container.innerHTML).toBe("")
  })

  it("muestran los textos pedidos cuando se activan (uso previsto en la DEMO)", () => {
    render(<><SimulatedStatsNotice show /><RealStreamNotice show /></>)
    expect(screen.getByTestId("simulated-stats-notice").textContent).toContain("Estadísticas simuladas para esta demostración")
    expect(screen.getByTestId("real-stream-notice").textContent).toContain("Transmisión real de Twitch")
  })
})
