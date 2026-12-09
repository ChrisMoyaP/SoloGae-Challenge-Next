// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest"
import { act, render, screen, cleanup, fireEvent } from "@testing-library/react"
import InfoTooltip from "@/components/InfoTooltip"
import { PrizePoolRules } from "./index"

describe("RF-112 — explicación del pozo en un tooltip", () => {
  afterEach(cleanup)

  it("contiene el 50 %, los dos premios fijos, el reparto del resto y el redondeo", () => {
    render(<PrizePoolRules basis="estimated" />)
    expect(screen.getByText("50 % del pozo.")).toBeDefined()
    expect(screen.getByText("Perseverancia y El Constante: $15.000 cada uno.")).toBeDefined()
    expect(screen.getByText(/partes iguales entre Especialista, Mejor KDA y Mejor Racha/)).toBeDefined()
    expect(screen.getByText(/sobrante se asigna en un orden fijo/)).toBeDefined()
    expect(screen.getByText("Pozo estimado")).toBeDefined()
  })

  it("indica cuando el pozo está confirmado", () => {
    render(<PrizePoolRules basis="confirmed" />)
    expect(screen.getByText("Pozo confirmado")).toBeDefined()
    expect(screen.getByText(/pagos confirmados por la organización/)).toBeDefined()
  })

  it("se abre con el foco del teclado y se cierra con Escape", () => {
    render(
      <InfoTooltip label="Cómo se reparte el pozo" title="Cómo se reparte el pozo">
        <PrizePoolRules basis="estimated" />
      </InfoTooltip>,
    )
    const btn = screen.getByRole("button", { name: "Cómo se reparte el pozo" })
    expect(screen.queryByRole("tooltip")).toBeNull()
    act(() => btn.focus())
    expect(screen.getByRole("tooltip").textContent).toContain("50 % del pozo")
    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.queryByRole("tooltip")).toBeNull()
  })

  it("un toque lo fija abierto (móvil) y otro lo cierra", () => {
    render(
      <InfoTooltip label="Cómo se reparte el pozo">
        <PrizePoolRules basis="estimated" />
      </InfoTooltip>,
    )
    const btn = screen.getByRole("button", { name: "Cómo se reparte el pozo" })
    fireEvent.click(btn)
    expect(screen.getByRole("tooltip")).toBeDefined()
    fireEvent.click(btn)
    expect(screen.queryByRole("tooltip")).toBeNull()
  })
})

describe("RF-112 — InfoTooltip: Escape tras abrir con el mouse", () => {
  afterEach(cleanup)

  it("no se vuelve a abrir al devolver el foco al botón", () => {
    render(
      <InfoTooltip label="Cómo se reparte el pozo">
        <PrizePoolRules basis="estimated" />
      </InfoTooltip>,
    )
    const btn = screen.getByRole("button", { name: "Cómo se reparte el pozo" })
    fireEvent.mouseEnter(btn)
    expect(screen.getByRole("tooltip")).toBeDefined()
    fireEvent.keyDown(document, { key: "Escape" })
    expect(document.activeElement).toBe(btn)
    expect(screen.queryByRole("tooltip")).toBeNull()
  })
})
