// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest"
import { render, cleanup } from "@testing-library/react"
import BannerMotto from "./index"

describe("BannerMotto", () => {
  afterEach(cleanup)

  it("conserva el contenedor pero no muestra los textos decorativos", () => {
    const { container } = render(
      <BannerMotto lines={["DESAFÍOS", "RIVALIDAD", "SUPERACIÓN"]} style={{ margin: 0 }} />,
    )
    const motto = container.querySelector(".sg-hero-motto")
    expect(motto).not.toBeNull()
    expect(motto?.textContent).toBe("")
  })
})
