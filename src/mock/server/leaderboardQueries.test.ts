import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { generateDataset } from "../../../mocks/generate"
import type { MockDataset } from "../../../mocks/types"

/**
 * RF-123 — Partidas válidas iniciadas durante una suspensión registrada. El ranking y los desafíos
 * las descuentan; las vistas informativas (perfil, estadísticas, predicción, histórico, rol y
 * últimas 10 del ranking) siguen mostrando todo lo jugado.
 */
function suspendedOf(data: MockDataset, gameName: string, matches = data.matches): { games: number; wins: number } {
  const p = data.participants.find((x) => x.gameName.toLowerCase() === gameName.toLowerCase())
  if (!p) return { games: 0, wins: 0 }
  const periods = data.sanctions
    .filter((s) => s.participantId === p.id && s.kind === "suspension" && s.startsAt)
    .map((s) => [Date.parse(s.startsAt!), s.endsAt ? Date.parse(s.endsAt) : Infinity] as const)
  const during = matches.filter(
    (m) => m.participantId === p.id && !m.onlyIn && m.gameDuration >= 300 && periods.some(([a, b]) => m.gameStartTimestamp >= a && m.gameStartTimestamp < b),
  )
  return { games: during.length, wins: during.filter((m) => m.win).length }
}

/**
 * RF-82 — Comparación antes/después de las consultas del ranking sobre los datos ficticios.
 * "Antes": una fila por partida de todos los participantes + agregación en Node.
 * "Después": agregación por posición + últimas 10 partidas (ROW_NUMBER) en la base.
 * Los tiempos son del emulador SQL en memoria (no de Postgres): solo orientativos.
 */
vi.mock("@/lib/db", async () => {
  const { createMockSql } = await import("./sql")
  return { default: createMockSql() }
})

let ds: MockDataset
let store: typeof import("./store")
const DAY = 86_400_000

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
})

afterAll(() => {
  store.setWorldForTests(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

function legacyMode(values: string[]): string | null {
  const counts: Record<string, number> = {}
  for (const v of values) if (v) counts[v] = (counts[v] ?? 0) + 1
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

describe("RF-82 consultas del ranking: resultados idénticos", () => {
  for (const [label, offsetDays] of [["mitad del torneo", 17], ["torneo terminado", 40]] as const) {
    it(`${label}: misma cantidad de partidas, victorias, rol y racha que la consulta anterior`, async () => {
      const now = Date.parse(ds.event.start) + offsetDays * DAY
      vi.setSystemTime(now)
      store.setSimNow(now, true)
      const sql = (await import("@/lib/db")).default
      const startMs = Date.parse(ds.event.start)
      const endMs = Date.parse(ds.event.end)

      // ── Antes (consulta original de app/api/leaderboard/route.ts).
      const t0 = performance.now()
      const legacy = (await sql`
        SELECT p.game_name, p.tag_line, mp.team_position, mp.win
        FROM match_participants mp
        JOIN participants p ON p.id = mp.participant_id
        WHERE p.active = true
          AND mp.game_start_timestamp >= ${startMs}
          AND mp.game_start_timestamp < ${endMs}
          AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
        ORDER BY mp.game_start_timestamp DESC
      `) as { game_name: string; tag_line: string; team_position: string | null; win: boolean }[]
      const legacyMs = performance.now() - t0
      const byPlayer = new Map<string, typeof legacy>()
      for (const r of legacy) byPlayer.set(`${r.game_name}#${r.tag_line}`, [...(byPlayer.get(`${r.game_name}#${r.tag_line}`) ?? []), r])

      // ── Después: la ruta real.
      const t1 = performance.now()
      const res = await (await import("../../../app/api/leaderboard/route")).GET()
      const routeMs = performance.now() - t1
      const rows = (await res.json()) as { base: { gameName: string; tagLine: string }; role: string | null; streak: boolean[]; tournament: { games: number; wins: number; losses: number } }[]

      let withMatches = 0
      let suspendedChecked = 0
      for (const r of rows) {
        const list = byPlayer.get(`${r.base.gameName}#${r.base.tagLine}`) ?? []
        if (list.length) withMatches++
        // RF-123: los totales del torneo descuentan las partidas jugadas durante una suspensión.
        const sus = suspendedOf(ds, r.base.gameName, store.visibleMatches())
        if (sus.games > 0) suspendedChecked++
        const games = list.length - sus.games
        const wins = list.filter((m) => m.win).length - sus.wins
        expect(r.tournament, r.base.gameName).toEqual({ games, wins, losses: games - wins })
        expect(r.role, r.base.gameName).toBe(legacyMode(list.map((m) => m.team_position ?? "")))
        expect(r.streak, r.base.gameName).toEqual(list.slice(0, 10).map((m) => m.win))
      }
      expect(withMatches).toBeGreaterThan(0)
      if (offsetDays === 40) expect(suspendedChecked).toBeGreaterThan(0)

      // Filas transferidas por la consulta nueva (mismas condiciones que la ruta).
      const positions = (await sql`
        SELECT mp.participant_id, mp.team_position, COUNT(*)::int AS games,
               SUM(CASE WHEN mp.win THEN 1 ELSE 0 END)::int AS wins,
               MAX(mp.game_start_timestamp) AS last_ts
        FROM match_participants mp
        JOIN participants p ON p.id = mp.participant_id
        WHERE p.active = true
          AND mp.game_start_timestamp >= ${startMs}
          AND mp.game_start_timestamp < ${endMs}
          AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
        GROUP BY mp.participant_id, mp.team_position
      `) as unknown[]
      const recent = (await sql`
        SELECT participant_id, win FROM (
          SELECT mp.participant_id, mp.win,
                 ROW_NUMBER() OVER (PARTITION BY mp.participant_id ORDER BY mp.game_start_timestamp DESC, mp.match_id DESC) AS rn
          FROM match_participants mp
          JOIN participants p ON p.id = mp.participant_id
          WHERE p.active = true
            AND mp.game_start_timestamp >= ${startMs}
            AND mp.game_start_timestamp < ${endMs}
            AND (mp.game_duration IS NULL OR mp.game_duration >= 300)
        ) recent
        WHERE rn <= ${10}
        ORDER BY participant_id, rn
      `) as unknown[]
      const after = positions.length + recent.length
      expect(after).toBeLessThan(legacy.length)
      console.info(
        `[RF-82] ${label}: filas de partidas antes=${legacy.length} (1 consulta) · después=${after} ` +
          `(${positions.length} por posición + ${recent.length} recientes, 2 consultas) · ` +
          `emulador: consulta anterior ${legacyMs.toFixed(1)} ms, ruta completa ${routeMs.toFixed(1)} ms`,
      )
    }, 60_000)
  }
})
