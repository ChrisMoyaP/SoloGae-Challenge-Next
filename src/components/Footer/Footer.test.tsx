// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest"
import { render, screen, cleanup } from "@testing-library/react"
import Footer from "./index"
import { RIOT_LEGAL_NOTICE_EN } from "@/constants/site"

describe("Footer", () => {
  afterEach(cleanup)

  it("enlaza reglamento, contacto, términos y privacidad", () => {
    render(<Footer />)
    const href = (name: string) =>
      screen.getByRole("link", { name }).getAttribute("href")

    expect(href("Reglamento del torneo")).toBe("/reglamento")
    expect(href("Términos y condiciones")).toBe("/terminos-y-condiciones")
    expect(href("Política de privacidad")).toBe("/politica-de-privacidad")
    // Sin canal configurado, Contacto lleva a la sección de contacto de los términos.
    expect(href("Contacto")).toBe("/terminos-y-condiciones#contacto")
  })

  it("muestra la descripción, el aviso legal de Riot y el copyright con el año actual", () => {
    render(<Footer />)
    expect(screen.getByText("Competición independiente de League of Legends.")).toBeDefined()
    expect(screen.getByText(RIOT_LEGAL_NOTICE_EN)).toBeDefined()
    expect(
      screen.getByText(new RegExp(`© ${new Date().getFullYear()} SoloGae`)),
    ).toBeDefined()
  })
})
