import { describe, it, expect, beforeAll, afterAll, vi } from "vitest"
import { NextRequest } from "next/server"
import { getEventConfig } from "@/constants/events"
import { buildChallenges, drawEventKey, riotIdKey } from "@/lib/challenges"
import { runConstantDraw } from "@/lib/constantDraw"
import { buildPerformanceSeries } from "@/lib/history/performanceSeries"
import type { ChallengesResponse } from "@/types/Challenges"
import type { PlayerHistoryResponse } from "@/types/PlayerHistory"
import type { TournamentMatch } from "@/lib/matchRules"
import { recordConstantDraw } from "../../scripts/admin/draw-record.mjs"
import { manyGames, resetMatchSeq, sequence, toChallengeRows } from "../fixtures/scenario"
import {
  blockExternalFetch, cleanupTestData, dbVerified, insertTestMatches, insertTestParticipants,
  newRunId, testGameName, testingSql, testMatchId, TEST_TAG, type TestParticipantSpec,
} from "./fixtures"

/**
 * RF-64 / RF-63 / RF-66…RF-72 — Integración REAL con la rama Neon `testing`:
 * persistencia multirregión, consultas de desafíos, historial, estadísticas, idempotencia de
 * la ingesta (ON CONFLICT), compatibilidad del esquema y registro inmutable del sorteo.
 * Datos ficticios identificados por ejecución; se limpian al final.
 */
const runId = newRunId()
const key = (n: number) => riotIdKey(testGameName(runId, n), TEST_TAG)

const SPECS: (TestParticipantSpec & { matches: () => TournamentMatch[] })[] = [
  // 101 partidas (elegible Mejor KDA), LAS, con partidas perfectas y un remake.
  { n: 1, alias: "[test] Sur 101", region: "LA2", matches: () => [...manyGames(96, { k: 6, d: 2, a: 6, champ: "Ahri" }), ...sequence("WWWWW", "2026-11-29T10:00", { champ: "Ahri", k: 4, d: 0, a: 4 }), ...sequence("R", "2026-11-29T20:00")] },
  // Exactamente 100 partidas: desde el ciclo 6 (RF-C6-04) ya es elegible para Mejor KDA, LAN.
  { n: 2, alias: "[test] Norte 100", region: "LA1", matches: () => [...manyGames(95, { k: 9, d: 1, a: 9, champ: "Zed" }), ...sequence("WLWLW", "2026-11-28T10:00", { champ: "Zed" })] },
  // EUW: racha larga con varios campeones.
  { n: 3, alias: "[test] Europa", region: "EUW1", matches: () => [...sequence("WWWWWWWL", "2026-11-24T10:00", { champ: "Lux" }), ...sequence("WWWL", "2026-11-25T10:00", { champ: "Jinx" })] },
  // NA: pocas partidas, constancia de 2 días.
  { n: 4, alias: "[test] Norteamérica", region: "NA1", matches: () => [...sequence("LLL", "2026-11-24T10:00"), ...sequence("WLW", "2026-11-26T10:00")] },
  // KR: sin partidas.
  { n: 5, alias: "[test] Corea", region: "KR", matches: () => [] },
  // Estados administrativos: no deben liderar categorías con premio.
  { n: 6, alias: "[test] Retirado", competitionStatus: "withdrawn", matches: () => sequence("WWWWWWWWWWWW", "2026-11-24T08:00", { everyMin: 30 }) },
  { n: 7, alias: "[test] Descalificado", competitionStatus: "disqualified", matches: () => sequence("WWWWWWWWWWWW", "2026-11-25T08:00", { everyMin: 30 }) },
]

const matchesByN = new Map<number, TournamentMatch[]>()
let ids: Map<number, string>

async function getChallenges(): Promise<ChallengesResponse> {
  const { GET } = await import("@/../app/api/challenges/route")
  const res = await GET()
  expect(res.status).toBe(200)
  return (await res.json()) as ChallengesResponse
}

async function getHistory(n: number): Promise<PlayerHistoryResponse> {
  const { GET } = await import("@/../app/api/player/history/route")
  const url = `http://localhost/api/player/history?gameName=${encodeURIComponent(testGameName(runId, n))}&tagLine=${TEST_TAG}`
  const res = await GET(new NextRequest(url))
  expect(res.status).toBe(200)
  return (await res.json()) as PlayerHistoryResponse
}

function rowsFor(n: number, ms: TournamentMatch[]) {
  return ms.map((m, i) => ({
    participantId: ids.get(n)!, matchId: testMatchId(runId, n * 1000 + i), ts: m.ts, win: m.win,
    kills: m.kills, deaths: m.deaths, assists: m.assists, champion: m.championName, duration: m.duration ?? 1800,
  }))
}

describe.runIf(dbVerified())("@db integración real (Neon testing)", () => {
  beforeAll(async () => {
    blockExternalFetch(vi)
    vi.spyOn(console, "error").mockImplementation(() => {})
    await cleanupTestData("") // restos ficticios de ejecuciones anteriores (solo patrón zzt…#TST)
    // Sorteos ficticios que haya dejado una ejecución interrumpida (solo periodo de prueba y candidatos zzt…).
    const sql = await testingSql()
    await sql`DELETE FROM prize_draws WHERE category = 'constant' AND event_key = ${drawEventKey(getEventConfig())} AND candidates::text LIKE ${"%zzt%"}`
    resetMatchSeq()
    ids = await insertTestParticipants(runId, SPECS)
    for (const s of SPECS) {
      const ms = s.matches()
      matchesByN.set(s.n, ms)
      await insertTestMatches(rowsFor(s.n, ms))
    }
  })

  afterAll(async () => {
    const sql = await testingSql()
    await sql`DELETE FROM prize_draws WHERE event_key = ${drawEventKey(getEventConfig())} AND candidates::text LIKE ${`%zzt${runId}%`}`
    await cleanupTestData(runId)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("persistencia multirregión y compatibilidad del esquema", async () => {
    const sql = await testingSql()
    const rows = (await sql`
      SELECT game_name, region, competition_status, prize_eligible FROM participants
      WHERE game_name LIKE ${`zzt${runId}%`} ORDER BY game_name`) as { region: string; competition_status: string }[]
    expect(rows.map((r) => r.region)).toEqual(["LA2", "LA1", "EUW1", "NA1", "KR", "LA2", "LA2"])
    expect(rows.map((r) => r.competition_status)).toEqual(["active", "active", "active", "active", "active", "withdrawn", "disqualified"])
    const cols = (await sql`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'participants'`) as { column_name: string }[]
    expect(cols.map((c) => c.column_name)).toEqual(expect.arrayContaining(["region", "competition_status", "prize_eligible", "puuid"]))
    await expect(sql`UPDATE participants SET competition_status = 'inventado' WHERE id = ${ids.get(1)!}`).rejects.toThrow()
  })

  it("la ingesta es idempotente: repetir inserciones no duplica partidas", async () => {
    const again = await insertTestMatches(rowsFor(3, matchesByN.get(3)!))
    expect(again).toBe(0)
    const sql = await testingSql()
    const [{ n }] = (await sql`SELECT COUNT(*)::int AS n FROM match_participants WHERE participant_id = ${ids.get(3)!}`) as { n: number }[]
    expect(n).toBe(12)
  })

  it("/api/challenges con datos reales coincide con el cálculo puro y aplica todos los criterios", async () => {
    const body = await getChallenges()
    const mine = new Set(SPECS.map((s) => key(s.n)))
    const players = body.players.filter((p) => mine.has(p.key))
    expect(players).toHaveLength(7)

    // Consistencia: mismo resultado que las funciones puras sobre las mismas partidas.
    const expected = buildChallenges(
      SPECS.flatMap((s) => toChallengeRows(
        { alias: s.alias, gameName: testGameName(runId, s.n), status: s.competitionStatus, region: s.region },
        matchesByN.get(s.n)!.map((m, i) => ({ ...m, matchId: testMatchId(runId, s.n * 1000 + i) })),
      )),
      { cfg: getEventConfig(), nowMs: Date.now() },
    )
    for (const p of expected.players) {
      const real = players.find((x) => x.key === p.key)!
      expect(real).toMatchObject({ games: p.games, wins: p.wins, kda: p.kda, perfectGames: p.perfectGames, bestStreak: p.bestStreak, constantDays: p.constantDays })
    }

    const by = (n: number) => players.find((p) => p.key === key(n))!
    expect(by(1).games).toBe(101) // el remake no cuenta
    expect(by(1).perfectGames).toBe(5)
    // RF-C6-04: 100 partidas ya compiten (Norte 100 tiene mayor KDA que Sur 101).
    expect(body.kda.map((s) => s.key).filter((k) => mine.has(k))).toEqual([key(2), key(1)])
    expect(body.kdaPending.find((p) => p.key === key(2))).toBeUndefined()
    expect(by(3)).toMatchObject({ bestStreak: 7, secondStreak: 3 })
    expect(by(4).constantDays).toBe(2)
    expect(by(5)).toMatchObject({ games: 0, specialist: null })
    // Retirado y descalificado: ven su rendimiento pero no aparecen en clasificaciones con premio.
    for (const list of [body.specialist, body.streak, body.kda, body.constant]) {
      expect(list.some((s) => s.key === key(6) || s.key === key(7))).toBe(false)
    }
    expect(by(6).bestStreak).toBe(12)
  })

  it("/api/player/history devuelve las partidas reales (fecha y duración) y reconstruye el histórico", async () => {
    const h = await getHistory(3)
    expect(h.matches).toHaveLength(12)
    expect(h.matches.every((m) => typeof m.duration === "number")).toBe(true)
    const cfg = getEventConfig()
    const series = buildPerformanceSeries({
      matches: h.matches, granularity: "day",
      range: { fromMs: cfg.start.getTime(), toMs: cfg.end.getTime() },
      event: { fromMs: cfg.start.getTime(), toMs: cfg.end.getTime() },
      nowMs: cfg.end.getTime(), lastSyncMs: h.lastSyncMs,
    })
    expect(series.filter((b) => b.games > 0).map((b) => [b.key, b.games])).toEqual([["2026-11-24", 8], ["2026-11-25", 4]])
    expect(series.at(-1)?.bestStreak).toBe(7)
    // Validación de parámetros y jugador inexistente.
    const { GET } = await import("@/../app/api/player/history/route")
    expect((await GET(new NextRequest("http://localhost/api/player/history?gameName=x&tagLine=%27--"))).status).toBe(400)
    expect((await GET(new NextRequest(`http://localhost/api/player/history?gameName=zzt${runId}99&tagLine=TST`))).status).toBe(404)
  })

  it("partidas recuperadas retroactivamente actualizan desafíos e histórico sin duplicar", async () => {
    // El participante 4 recupera una tercera partida del 26-nov (antes tenía 3 ese día) y una del 25.
    resetMatchSeq()
    const recovered = sequence("WWW", "2026-11-25T09:00")
    const inserted = await insertTestMatches(rowsFor(4, recovered).map((r, i) => ({ ...r, matchId: testMatchId(runId, 4900 + i) })))
    expect(inserted).toBe(3)
    const { invalidateServerCache } = await import("@/lib/serverCache")
    invalidateServerCache()
    const body = await getChallenges()
    expect(body.players.find((p) => p.key === key(4))?.constantDays).toBe(3)
  })

  it("/api/stats/tops agrega desde la base sin consultar Riot", async () => {
    const { GET } = await import("@/../app/api/stats/tops/route")
    const res = await GET()
    expect(res.status).toBe(200)
    const body = (await res.json()) as Record<string, { gameName: string }[]>
    expect(Object.keys(body)).toEqual(expect.arrayContaining(["kills", "deaths", "assists", "kda", "csPerMinute"]))
  })

  it("registro del sorteo de El Constante: verificable, inmutable y leído por /api/challenges", async () => {
    const sql = await testingSql()
    // Candidatos ficticios de esta ejecución (no participantes reales).
    const candidates = [1, 2].map((n) => ({ gameName: testGameName(runId, n), tagLine: TEST_TAG, alias: `[test] ${n}` }))
    const result = runConstantDraw(candidates, `semilla-ficticia-${runId}`)
    const eventKey = drawEventKey(getEventConfig())
    const existing = (await sql`SELECT 1 FROM prize_draws WHERE category = 'constant' AND event_key = ${eventKey}`) as unknown[]
    expect(existing).toHaveLength(0) // periodo ficticio sin sorteo previo
    expect((await recordConstantDraw(sql, { eventKey, result, seed: `semilla-ficticia-${runId}` })).recorded).toBe(true)
    expect((await recordConstantDraw(sql, { eventKey, result: runConstantDraw(candidates, "otra-semilla-xyz"), seed: "otra-semilla-xyz" })).recorded).toBe(false)
    const [row] = (await sql`SELECT winner_game_name FROM prize_draws WHERE category = 'constant' AND event_key = ${eventKey}`) as { winner_game_name: string }[]
    expect(row.winner_game_name).toBe(result.winner.gameName)
  })
})
