import { describe, expect, it } from "vitest"
import { pageItems } from "./pageItems"

describe("pageItems (paginador)", () => {
  it("muestra primera, última y vecinas, con saltos donde corresponde", () => {
    expect(pageItems(1, 25)).toEqual([1, 2, 3, 4, 5, null, 25])
    expect(pageItems(12, 25)).toEqual([1, null, 11, 12, 13, null, 25])
    expect(pageItems(25, 25)).toEqual([1, null, 21, 22, 23, 24, 25])
  })

  it("mantiene siempre 7 elementos e incluye la página actual", () => {
    for (let p = 1; p <= 25; p++) {
      expect(pageItems(p, 25)).toHaveLength(7)
      expect(pageItems(p, 25)).toContain(p)
    }
  })

  it("sin saltos cuando hay pocas páginas", () => {
    expect(pageItems(2, 3)).toEqual([1, 2, 3])
    expect(pageItems(1, 1)).toEqual([1])
  })
})
