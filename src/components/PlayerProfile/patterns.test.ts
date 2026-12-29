import { describe, expect, it } from "vitest"
import type { HistoryMatch } from "@/lib/history/performanceSeries"
import { buildPlayPatterns } from "./patterns"

let id = 0
const match = (iso: string, win: boolean, minutes = 30, teamId = 100): HistoryMatch =>
  ({ matchId: `LA2_${++id}`, ts: Date.parse(`${iso}-03:00`), win, kills: 1, deaths: 1, assists: 1, championName: "Ahri", duration: minutes * 60, teamId })

const groups = (ms: HistoryMatch[]) =>
  Object.fromEntries(buildPlayPatterns(ms)!.groups.map((g) => [g.title, g.rows.map((r) => [r.games, r.winrate])]))

describe("buildPlayPatterns", () => {
  it("sin partidas válidas (vacío o solo remakes) devuelve null", () => {
    expect(buildPlayPatterns([])).toBeNull()
    expect(buildPlayPatterns([match("2026-11-24T10:00:00", false, 3)])).toBeNull()
  })

  it("una pausa de 1 hora desde el fin de la partida inicia otra sesión; el resultado anterior solo cuenta dentro de ella", () => {
    const ms = [
      match("2026-11-24T10:00:00", true), // termina 10:30
      match("2026-11-24T11:29:00", false), // 59 min: misma sesión, tras victoria
      match("2026-11-24T12:59:00", true), // termina 11:59 + 60 min: otra sesión
    ]
    expect(buildPlayPatterns(ms)).toMatchObject({ gamesPerSession: 1.5, secondsPlayed: 5400 })
    expect(groups(ms)["Después de ganar o perder"]).toEqual([[1, 0], [0, null]])
    expect(groups(ms)["Según la partida de la sesión"]).toEqual([[3, 67], [0, null], [0, null]])
  })

  it("reparte por hora de Chile, duración y lado", () => {
    const g = groups([
      match("2026-11-24T00:00:00", true, 24.9, 100), match("2026-11-24T06:00:00", false, 25, 200),
      match("2026-11-24T17:59:00", true, 34.9, 200), match("2026-11-24T23:59:00", true, 35, 100),
    ])
    expect(g["Por horario"]).toEqual([[1, 100], [1, 0], [1, 100], [1, 100]])
    expect(g["Por duración"]).toEqual([[1, 100], [2, 50], [1, 100]])
    expect(g["Lado del mapa"]).toEqual([[2, 100], [2, 50]])
  })
})
