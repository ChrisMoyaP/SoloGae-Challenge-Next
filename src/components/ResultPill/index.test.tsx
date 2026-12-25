// @vitest-environment jsdom
import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import ResultPill from "./index"

const text = (win: boolean, duration: number | null) => render(<ResultPill win={win} duration={duration} />).container.textContent

describe("ResultPill", () => {
  it("un remake no se muestra como victoria ni derrota", () => {
    expect(text(true, 86)).toBe("Remake")
    expect(text(false, 299)).toBe("Remake")
  })
  it("remake provocado por el participante", () => {
    expect(render(<ResultPill win duration={86} ownRemake />).container.textContent).toBe("Remake · AFK propio")
  })
  it("derrota por rendición con un compañero AFK: sigue siendo derrota, con el motivo", () => {
    expect(render(<ResultPill win={false} duration={540} excused />).container.textContent).toBe("Derrota · AFK aliado")
  })
  it("desde 300 s, o sin duración conocida, muestra el resultado", () => {
    expect(text(true, 300)).toBe("Victoria")
    expect(text(false, 540)).toBe("Derrota")
    expect(text(true, null)).toBe("Victoria")
  })
})
