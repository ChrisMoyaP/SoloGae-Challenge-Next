import { describe, expect, it } from "vitest"
import { buildOpggUrl } from "./OpGG"

describe("buildOpggUrl", () => {
  it("mantiene LAS por defecto", () => {
    expect(buildOpggUrl("Ana Pérez", "LAS")).toBe("https://op.gg/lol/summoners/las/Ana%20P%C3%A9rez-LAS")
  })
  it("usa la región del participante", () => {
    expect(buildOpggUrl("Eve", "EUW", "EUW1")).toBe("https://op.gg/lol/summoners/euw/Eve-EUW")
    expect(buildOpggUrl("Kim", "KR1", "KR")).toContain("/kr/")
    expect(buildOpggUrl("Sam", "SG", "SG2")).toContain("/sg/")
    expect(buildOpggUrl("Ola", "EUNE", "EUN1")).toContain("/eune/")
  })
})
