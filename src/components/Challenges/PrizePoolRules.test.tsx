// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest"
import { act, render, screen, cleanup, fireEvent } from "@testing-library/react"
import InfoTooltip from "@/components/InfoTooltip"
import { PrizePoolRules } from "./index"

describe("RF-112 — explicación del pozo en un tooltip", () => {
  afterEach(cleanup)

  it("contiene el 50 %, los dos premios fijos (ciclo 6), el reparto del resto y el redondeo, sin categoría de invitados", () => {
    render(<PrizePoolRules basis="calculated" />)
    expect(screen.getByText("50 % del pozo.")).toBeDefined()
    expect(screen.getByText("Top 2: $30.000. El Constante: $15.000.")).toBeDefined()
    expect(screen.getByText(/premios fijos se reparte en partes iguales entre Mejor Racha, Especialista y Mejor KDA/)).toBeDefined()
    // Cierre del ciclo 6: todos los participantes confirmados aportan al pozo; ya no existe la fila "Invitados".
    expect(screen.queryByText(/invitados/i)).toBeNull()
    expect(screen.queryByText(/Perseverancia/)).toBeNull()
    expect(screen.getByText(/sobrante se asigna en un orden fijo/)).toBeDefined()
    expect(screen.getByText("Pozo estimado")).toBeDefined()
  })

  // RF-C7-05: el pozo ya no depende de "pagos confirmados"; se congela al inicio con los participantes confirmados.
  it("indica cuando el pozo está congelado", () => {
    render(<PrizePoolRules basis="frozen" />)
    expect(screen.getByText("Pozo congelado")).toBeDefined()
    expect(screen.getByText(/Congelado al inicio con los participantes confirmados/)).toBeDefined()
    expect(screen.queryByText(/pagos confirmados/i)).toBeNull()
  })

  it("pozo sin congelar: participantes confirmados como base", () => {
    render(<PrizePoolRules basis="calculated" />)
    expect(screen.getByText(/participantes confirmados \(inscripciones no retiradas\)/)).toBeDefined()
  })

  it("se abre con el foco del teclado y se cierra con Escape", () => {
    render(
      <InfoTooltip label="Cómo se reparte el pozo" title="Cómo se reparte el pozo">
        <PrizePoolRules basis="calculated" />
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
        <PrizePoolRules basis="calculated" />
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
        <PrizePoolRules basis="calculated" />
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
