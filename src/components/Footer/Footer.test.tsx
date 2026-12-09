// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"
import Footer from "./index"
import { RIOT_LEGAL_NOTICE_EN, RIOT_LEGAL_NOTICE_ES } from "@/constants/site"

describe("Footer", () => {
  afterEach(cleanup)

  it("enlaza reglamento, contacto, términos y privacidad", () => {
    render(<Footer />)
    const href = (name: string) =>
      screen.getByRole("link", { name }).getAttribute("href")

    expect(href("Reglamento del torneo")).toBe("/reglamento")
    expect(href("Términos y condiciones")).toBe("/terminos-y-condiciones")
    expect(href("Política de privacidad")).toBe("/politica-de-privacidad")
    // RF-108: Contacto lleva al formulario independiente (antes: /terminos-y-condiciones#contacto).
    expect(href("Contacto")).toBe("/contacto")
  })

  it("muestra la descripción, el aviso legal de Riot y el copyright con el año actual", () => {
    render(<Footer />)
    expect(screen.getByText("Competición independiente de League of Legends.")).toBeDefined()
    expect(screen.getByText(RIOT_LEGAL_NOTICE_EN)).toBeDefined()
    expect(screen.getByText(RIOT_LEGAL_NOTICE_EN).getAttribute("lang")).toBe("en")
    expect(
      screen.getByText(new RegExp(`© ${new Date().getFullYear()} SoloGae`)),
    ).toBeDefined()
  })

  it("RF-102: muestra el aviso de Riot una sola vez, con la traducción y el original visibles", () => {
    const { container } = render(<Footer />)
    expect(screen.getAllByText(RIOT_LEGAL_NOTICE_ES)).toHaveLength(1)
    expect(screen.getAllByText(RIOT_LEGAL_NOTICE_EN)).toHaveLength(1)
    // El original no queda plegado dentro de un <details> (Riot exige que sea visible).
    expect(container.querySelector("details")).toBeNull()
  })
})
