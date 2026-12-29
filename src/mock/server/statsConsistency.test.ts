import { readFileSync } from "node:fs"
import path from "node:path"
import { NextRequest } from "next/server"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { generateDataset } from "../../../mocks/generate"
import type { MockDataset } from "../../../mocks/types"
import { buildPerformanceSeries, type HistoryMatch } from "@/lib/history/performanceSeries"
import { REMAKE_MAX_DURATION_SECONDS } from "@/lib/matchRules"
import { calcWinrate } from "@/utils/CalcWinrate"
import { isPrizeEligible, leaderboardAdminFlags } from "@/lib/eligibility"

/**
 * RF-123 — Partidas válidas iniciadas durante una suspensión registrada. El ranking y los desafíos
 * las descuentan; las vistas informativas (perfil, estadísticas, predicción, histórico, rol y
 * últimas 10 del ranking) siguen mostrando todo lo jugado.
 */
function suspendedOf(data: MockDataset, gameName: string): { games: number; wins: number } {
  const p = data.participants.find((x) => x.gameName.toLowerCase() === gameName.toLowerCase())
  if (!p) return { games: 0, wins: 0 }
  const periods = data.sanctions
    .filter((s) => s.participantId === p.id && s.kind === "suspension" && s.startsAt)
    .map((s) => [Date.parse(s.startsAt!), s.endsAt ? Date.parse(s.endsAt) : Infinity] as const)
  const during = data.matches.filter(
    (m) => m.participantId === p.id && !m.onlyIn && m.gameDuration >= 300 && periods.some(([a, b]) => m.gameStartTimestamp >= a && m.gameStartTimestamp < b),
  )
  return { games: during.length, wins: during.filter((m) => m.win).length }
}

/**
 * RF-76 — Mismas partidas válidas, misma definición de victoria, misma racha y misma precisión
 * de win rate en ranking, perfil, desafíos, estadísticas, predicción e histórico. Se comparan
 * las rutas REALES sobre los datos ficticios (incluyen remakes, partidas 0/0/0 y partidas
 * recuperadas tardíamente).
 */
vi.mock("@/lib/db", async () => {
  const { createMockSql } = await import("./sql")
  return { default: createMockSql() }
})

let ds: MockDataset
let store: typeof import("./store")
const DAY = 86_400_000

async function json(res: Response) {
  expect(res.status).toBe(200)
  return res.json()
}

beforeAll(async () => {
  ds = generateDataset()
  vi.stubEnv("NEXT_PUBLIC_EVENT_NAME", ds.event.name)
  vi.stubEnv("NEXT_PUBLIC_EVENT_START", ds.event.start)
  vi.stubEnv("NEXT_PUBLIC_EVENT_END", ds.event.end)
  vi.useFakeTimers({ toFake: ["Date"] })
  store = await import("./store")
  const fetchMod = await import("./fetchInterceptor")
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const res = await fetchMod.mockFetchResponse(input)
    if (res === "passthrough") throw new Error("sin red en pruebas")
    return res
  })
  store.setWorldForTests(ds)
  const now = Date.parse(ds.event.end) + DAY
  vi.setSystemTime(now)
  store.setSimNow(now, true)
})

afterAll(() => {
  store.setWorldForTests(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe("RF-76 consistencia entre pantallas", () => {
  it("partidas, victorias y win rate coinciden en ranking, desafíos, perfil, estadísticas y predicción", async () => {
    const leaderboard = await json(await (await import("../../../app/api/leaderboard/route")).GET())
    const challenges = await json(await (await import("../../../app/api/challenges/route")).GET())
    const tstats = await json(await (await import("../../../app/api/tournament-stats/route")).GET())
    const prediction = await json(await (await import("../../../app/api/prediction/route")).GET())
    const detailRoute = await import("../../../app/api/participants/detail/route")
    const playerRoute = await import("../../../app/api/player/route")

    type Ch = { gameName: string; games: number; wins: number }
    const byName = <T,>(list: T[], name: (x: T) => string) => new Map(list.map((x) => [name(x).toLowerCase(), x]))
    const ch = byName<Ch>(challenges.players, (p) => p.gameName)
    const ts = byName<{ gameName: string; wins: number; losses: number; wr: number }>(tstats.players, (p) => p.gameName)
    const pr = byName<{ gameName: string; winrate: number }>(prediction, (p) => p.gameName)

    let withRemakes = 0
    let withSuspensions = 0
    for (const row of leaderboard as { base: { gameName: string; tagLine: string; competitionStatus: string; prizeEligible: boolean; twitch: string }; tournament: { games: number; wins: number; losses: number } }[]) {
      const key = row.base.gameName.toLowerCase()
      const c = ch.get(key)!
      const t = ts.get(key)!
      expect(row.tournament.games, `ranking ${key}`).toBe(c.games)
      expect(row.tournament.wins, `ranking ${key}`).toBe(c.wins)
      // Vistas informativas: todo lo jugado (= competitivo + partidas suspendidas, RF-123).
      const sus = suspendedOf(ds, key)
      if (sus.games > 0) withSuspensions++
      const games = c.games + sus.games
      const wins = c.wins + sus.wins
      expect(t.wins + t.losses, `estadísticas ${key}`).toBe(games)
      expect(t.wins, `estadísticas ${key}`).toBe(wins)
      expect(t.wr, `WR ${key}`).toBe(calcWinrate(wins, games - wins))
      // RF-02 (ciclo 10): la predicción solo incluye a quienes pueden ganar.
      const eligible = isPrizeEligible(leaderboardAdminFlags(row.base))
      expect(pr.has(key), `predicción ${key}`).toBe(eligible)
      if (eligible) expect(pr.get(key)!.winrate, `predicción ${key}`).toBeCloseTo(games ? (wins / games) * 100 : 0, 9)
      const detail = await json(await detailRoute.GET(new NextRequest(`http://x/api/participants/detail?gameName=${row.base.gameName}&tagLine=${row.base.tagLine}`)))
      expect(detail.stats.games, `perfil ${key}`).toBe(games)
      expect(detail.stats.wins, `perfil ${key}`).toBe(wins)
      const profile = await json(await playerRoute.GET(new NextRequest(`http://x/api/player?gameName=${row.base.gameName}&tagLine=${row.base.tagLine}`)))
      const played = ds.matches.filter((m) => m.participantId === ds.participants.find((x) => x.gameName.toLowerCase() === key)!.id && !m.onlyIn && m.gameDuration >= REMAKE_MAX_DURATION_SECONDS)
      for (const c of profile.topChamps as { name: string; games: number }[]) expect(c.games, `campeones ${key}`).toBe(played.filter((m) => m.championName === c.name).length)
      expect(profile.topChamps.length > 0, `campeones ${key}`).toBe(games > 0)
      const p = ds.participants.find((x) => x.gameName.toLowerCase() === key)!
      if (ds.matches.some((m) => m.participantId === p.id && m.gameDuration < REMAKE_MAX_DURATION_SECONDS)) withRemakes++
    }
    // Los datos incluyen participantes con remakes: la prueba no es trivial.
    expect(withRemakes).toBeGreaterThan(0)
    expect(withSuspensions).toBeGreaterThan(0)
  }, 60_000)

  it("la mejor racha del histórico de rendimiento coincide con la de Mejor Racha", async () => {
    const challenges = await json(await (await import("../../../app/api/challenges/route")).GET())
    const history = await import("../../../app/api/player/history/route")
    const fromMs = Date.parse(ds.event.start)
    const toMs = Date.parse(ds.event.end)
    for (const p of challenges.players as { gameName: string; tagLine: string; bestStreak: number; games: number }[]) {
      const h = await json(await history.GET(new NextRequest(`http://x/api/player/history?gameName=${p.gameName}&tagLine=${p.tagLine}`)))
      const series = buildPerformanceSeries({
        matches: h.matches as HistoryMatch[],
        granularity: "day",
        range: { fromMs, toMs },
        event: { fromMs, toMs },
        nowMs: toMs + DAY,
        lastSyncMs: toMs,
      })
      const last = series[series.length - 1]
      // El histórico del perfil muestra todo lo jugado: no se compara la racha de quien tuvo
      // partidas suspendidas (Mejor Racha las descuenta, RF-123), pero sí su total.
      const sus = suspendedOf(ds, p.gameName)
      if (sus.games === 0) expect(last?.bestStreak ?? 0, p.gameName).toBe(p.bestStreak)
      expect(last?.cumGames ?? 0, p.gameName).toBe(p.games + sus.games)
    }
  }, 60_000)

  it("las consultas agregadas excluyen remakes con el mismo umbral que validTournamentMatches", () => {
    const routes = [
      // Ciclo 6: la lógica del ranking se movió a src/lib/leaderboardServer.ts (la ruta solo la llama).
      "src/lib/leaderboardServer.ts",
      "app/api/participants/insights/route.ts",
      "src/lib/matchHistory.ts",
      "src/lib/championStats.ts",
      "src/lib/playerRecords.ts",
      "app/api/participants/detail/route.ts",
      "app/api/stats/tops/route.ts",
      "app/api/tournament-stats/route.ts",
      "app/api/prediction/route.ts",
      "app/api/estadisticas/coincidencias/route.ts",
    ]
    for (const r of routes) {
      const src = readFileSync(path.join(process.cwd(), r), "utf8")
      expect(src, r).toMatch(new RegExp(`game_duration IS NULL OR (mp\\.)?game_duration >= ${REMAKE_MAX_DURATION_SECONDS}\\)`))
    }
  })
})
