import { describe, expect, it } from "vitest"
import { mainRole } from "./leaderboardRole"

/** Implementación anterior (moda sobre partidas en orden de fecha descendente), para comparar. */
function legacyMode(values: string[]): string | null {
  const counts: Record<string, number> = {}
  for (const v of values) if (v) counts[v] = (counts[v] ?? 0) + 1
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

describe("mainRole (RF-82)", () => {
  it("coincide con la moda anterior en casos aleatorios, incluidos empates y posiciones vacías", () => {
    const POS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", ""]
    let seed = 7
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
    for (let t = 0; t < 500; t++) {
      const n = Math.floor(rnd() * 12)
      const matches = Array.from({ length: n }, (_, i) => ({ pos: POS[Math.floor(rnd() * POS.length)], ts: 1000 + i }))
      const desc = [...matches].sort((a, b) => b.ts - a.ts)
      const groups = new Map<string, { team_position: string | null; games: number; last_ts: number }>()
      for (const m of matches) {
        const g = groups.get(m.pos) ?? { team_position: m.pos || null, games: 0, last_ts: 0 }
        g.games++
        g.last_ts = Math.max(g.last_ts, m.ts)
        groups.set(m.pos, g)
      }
      expect(mainRole([...groups.values()])).toBe(legacyMode(desc.map((m) => m.pos)))
    }
  })
})
