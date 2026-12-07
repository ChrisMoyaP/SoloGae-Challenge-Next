import { describe, expect, it } from "vitest"
import { isPrizeEligible, leaderboardAdminFlags, prizeIneligibilityReason } from "./eligibility"

/** RF-92 — Estados administrativos y derecho a premios. */
describe("elegibilidad para premios (RF-92)", () => {
  it("descalificado, retirado (estado o marcador) y sin derecho no pueden optar", () => {
    expect(prizeIneligibilityReason(leaderboardAdminFlags({ competitionStatus: "disqualified" }))).toBe("Descalificado")
    expect(prizeIneligibilityReason(leaderboardAdminFlags({ competitionStatus: "withdrawn" }))).toBe("Retirado")
    expect(prizeIneligibilityReason(leaderboardAdminFlags({ twitch: "RETIRADO" }))).toBe("Retirado")
    expect(prizeIneligibilityReason(leaderboardAdminFlags({ prizeEligible: false }))).toBe("Sin derecho a premios")
    expect(prizeIneligibilityReason(leaderboardAdminFlags({ prizeEligible: "false" }))).toBe("Sin derecho a premios")
  })

  it("activo y suspendido conservan la elegibilidad (la suspensión no está definida); sin migración = activo", () => {
    for (const base of [{}, { competitionStatus: "active" }, { competitionStatus: "suspended" }, { competitionStatus: "otro" }, { prizeEligible: "true" }]) {
      const flags = leaderboardAdminFlags(base)
      expect(isPrizeEligible(flags)).toBe(true)
      expect(prizeIneligibilityReason(flags)).toBeNull()
    }
  })
})
