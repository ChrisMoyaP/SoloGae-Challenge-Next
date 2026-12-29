import { describe, expect, it } from "vitest"
import {
  DEFAULT_PLATFORM,
  PLATFORM_IDS,
  accountRouteHost,
  matchHostForMatchId,
  matchRouteHost,
  parsePlatform,
  platformFromMatchId,
  platformHost,
  platformLabel,
  resolvePlatform,
} from "./regions"

describe("regions", () => {
  it("normaliza códigos de plataforma y abreviaturas", () => {
    expect(parsePlatform("LA2")).toBe("LA2")
    expect(parsePlatform(" las ")).toBe("LA2")
    expect(parsePlatform("lan")).toBe("LA1")
    expect(parsePlatform("EUW")).toBe("EUW1")
    expect(parsePlatform("euw1")).toBe("EUW1")
    expect(parsePlatform("KR")).toBe("KR")
    expect(parsePlatform("oce")).toBe("OC1")
  })

  it("rechaza regiones inválidas", () => {
    expect(parsePlatform("")).toBeNull()
    expect(parsePlatform(undefined)).toBeNull()
    expect(parsePlatform("MARTE")).toBeNull()
    expect(parsePlatform("americas")).toBeNull()
  })

  it("usa LA2 para participantes sin región (compatibilidad)", () => {
    expect(DEFAULT_PLATFORM).toBe("LA2")
    expect(resolvePlatform(null)).toBe("LA2")
    expect(resolvePlatform("valor-raro")).toBe("LA2")
    expect(resolvePlatform("NA1")).toBe("NA1")
  })

  it("construye hosts de plataforma", () => {
    expect(platformHost("LA2")).toBe("https://la2.api.riotgames.com")
    expect(platformHost("EUW1")).toBe("https://euw1.api.riotgames.com")
  })

  it("asigna el enrutamiento regional de match-v5", () => {
    expect(matchRouteHost("LA2")).toBe("https://americas.api.riotgames.com")
    expect(matchRouteHost("BR1")).toBe("https://americas.api.riotgames.com")
    expect(matchRouteHost("EUN1")).toBe("https://europe.api.riotgames.com")
    expect(matchRouteHost("KR")).toBe("https://asia.api.riotgames.com")
    expect(matchRouteHost("OC1")).toBe("https://sea.api.riotgames.com")
    expect(matchRouteHost("VN2")).toBe("https://sea.api.riotgames.com")
  })

  it("account-v1 nunca usa SEA", () => {
    for (const p of PLATFORM_IDS) expect(accountRouteHost(p)).not.toContain("sea.")
    expect(accountRouteHost("SG2")).toBe("https://asia.api.riotgames.com")
    expect(accountRouteHost("EUW1")).toBe("https://europe.api.riotgames.com")
  })

  it("deriva la plataforma desde el matchId", () => {
    expect(platformFromMatchId("EUW1_6789")).toBe("EUW1")
    expect(platformFromMatchId("LA2_1")).toBe("LA2")
    expect(platformFromMatchId("XX_1")).toBeNull()
    expect(matchHostForMatchId("KR_55")).toBe("https://asia.api.riotgames.com")
    expect(matchHostForMatchId("XX_1", "NA1")).toBe("https://americas.api.riotgames.com")
  })

  it("muestra etiquetas legibles", () => {
    expect(platformLabel("LA2")).toBe("LAS")
    expect(platformLabel(null)).toBe("LAS")
    expect(platformLabel("EUW1")).toBe("EUW")
  })
})
