import { describe, it, expect, beforeEach } from "vitest"
import { isRemake, validTournamentMatches, REMAKE_MAX_DURATION_SECONDS } from "./matchRules"
import { match, resetMatchSeq, TEST_EVENT } from "../../tests/fixtures/scenario"

describe("partidas válidas", () => {
  beforeEach(() => resetMatchSeq())

  it("remake por duración (< 5 min)", () => {
    expect(isRemake(REMAKE_MAX_DURATION_SECONDS - 1)).toBe(true)
    expect(isRemake(REMAKE_MAX_DURATION_SECONDS)).toBe(false)
    expect(isRemake(null)).toBe(false)
  })

  it("deduplica, descarta remakes y fuera de periodo, y ordena por timestamp real", () => {
    const late = match({ at: "2026-11-25T10:00", win: true })
    const early = match({ at: "2026-11-24T10:00", win: false })
    const remake = match({ at: "2026-11-24T11:00", win: false, duration: 190 })
    const outside = match({ at: "2026-12-01T00:30", win: true })
    const valid = validTournamentMatches([late, early, late, remake, outside], { fromMs: TEST_EVENT.start.getTime(), toMs: TEST_EVENT.end.getTime() })
    expect(valid.map((m) => m.matchId)).toEqual([early.matchId, late.matchId])
  })
})
