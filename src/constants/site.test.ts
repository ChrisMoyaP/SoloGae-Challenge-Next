import { describe, it, expect } from "vitest"
import { parseContactChannel, RIOT_LEGAL_NOTICE_EN } from "./site"

describe("parseContactChannel", () => {
  it("devuelve null si no hay canal configurado", () => {
    expect(parseContactChannel(undefined, undefined)).toBeNull()
    expect(parseContactChannel("   ", "Discord")).toBeNull()
  })

  it("acepta https y usa el host como etiqueta por defecto", () => {
    expect(parseContactChannel("https://example.com/contacto", undefined)).toEqual({
      href: "https://example.com/contacto",
      label: "example.com",
      external: true,
    })
  })

  it("acepta mailto y usa la dirección como etiqueta por defecto", () => {
    expect(parseContactChannel("mailto:admin@example.com", "")).toEqual({
      href: "mailto:admin@example.com",
      label: "admin@example.com",
      external: false,
    })
  })

  it("rechaza esquemas no permitidos o URLs inválidas", () => {
    expect(parseContactChannel("javascript:alert(1)", "x")).toBeNull()
    expect(parseContactChannel("http://example.com", "x")).toBeNull()
    expect(parseContactChannel("no es una url", "x")).toBeNull()
  })
})

describe("aviso legal de Riot Games", () => {
  it("usa SoloGae como nombre del producto y conserva el texto oficial", () => {
    expect(RIOT_LEGAL_NOTICE_EN).toBe(
      "SoloGae isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.",
    )
  })
})
