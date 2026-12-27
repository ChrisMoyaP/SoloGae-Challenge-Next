// @vitest-environment jsdom
import { describe, it, expect } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import PredictionPanel from "./index"

describe("PredictionPanel component", () => {
  it("muestra mensaje vacío cuando no hay entradas", () => {
    render(<PredictionPanel entries={[]} />)
    expect(
      screen.getByText("No hay datos para calcular la predicción."),
    ).toBeDefined()
  })

  it("renderiza los jugadores con su porcentaje y enlace a su perfil", () => {
    const entries = [
      {
        alias: "Moya",
        gameName: "Moya12345",
        tagLine: "LAS",
        winrate: 58,
        pct: 62.4,
      },
      {
        alias: "Diego",
        gameName: "PepeTelaXupo",
        tagLine: "Duo",
        winrate: 51,
        pct: 37.6,
      },
    ]

    render(<PredictionPanel entries={entries} />)

    expect(screen.getByText("Moya")).toBeDefined()
    expect(screen.getByText("62.4%")).toBeDefined()
    expect(screen.getByText("Diego")).toBeDefined()
    expect(screen.getByText("37.6%")).toBeDefined()

    const link = screen.getByRole("link", { name: /Moya/i })
    expect(link.getAttribute("href")).toBe("/player/Moya12345~LAS")
  })

  it("RF-02: separa sin datos de opción baja y explica los factores", () => {
    cleanup()
    render(
      <PredictionPanel
        entries={[
          { alias: "Alta", gameName: "Alta", tagLine: "LAS", winrate: 60, pct: 99.96 },
          { alias: "Baja", gameName: "Baja", tagLine: "LAS", winrate: 40, pct: 0.04 },
          { alias: "Nuevo", gameName: "Nuevo", tagLine: "LAS", winrate: 0, pct: null },
        ]}
      />,
    )
    expect(screen.getByText("<0.1%")).toBeDefined()
    expect(screen.queryByRole("link", { name: /Nuevo/ })).toBeNull()
    expect(screen.getByTestId("prediction-no-data").textContent).toContain("Nuevo")
    fireEvent.click(screen.getByRole("button", { name: "Cómo se calcula la predicción" }))
    const tip = screen.getByRole("tooltip")
    expect(tip.textContent).toContain("Estimación orientativa")
    expect(tip.querySelectorAll("li")).toHaveLength(5)
  })
})
