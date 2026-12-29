import { describe, expect, it } from "vitest"
import { vi } from "vitest"
vi.mock("@/lib/db", () => ({ default: vi.fn() }))
import { RANK_STALE_MS, RECHECK_MS, SWEEP_MS, listingDecision, rankIsStale, type LiveRow } from "./liveDetection"

/** Ciclo 9 — Detección de partidas terminadas con spectator (sin listar a todos en cada ejecución). */
const NOW = Date.parse("2027-01-20T22:00:00Z")
const iso = (ms: number) => new Date(ms).toISOString()
const row = (over: Partial<LiveRow> = {}): LiveRow => ({
  participant_id: "p1", in_game: false, game_id: null, rank_checked_at: null, live_checked_at: iso(NOW - 120_000),
  recheck_until: null, listed_at: iso(NOW - 60_000), ...over,
})
const game = (id: number) => ({ inGame: true, game: { gameId: id, gameQueueConfigId: 420, gameLength: 300, gameStartTime: 1, participants: [] } })

describe("listingDecision", () => {
  it("en la misma partida no se lista (no puede haber terminado otra)", () => {
    expect(listingDecision(row({ in_game: true, game_id: "7" }), game(7), NOW)).toMatchObject({ due: false, reason: "in_game" })
  })
  it("salió de la partida → se lista ya y se relista durante 10 min hasta que Riot publique el detalle", () => {
    const d = listingDecision(row({ in_game: true, game_id: "7" }), { inGame: false, game: null }, NOW)
    expect(d).toMatchObject({ due: true, reason: "game_finished", recheckUntil: NOW + RECHECK_MS })
  })
  it("encadenó otra partida (cambió el gameId) → la anterior terminó", () => {
    expect(listingDecision(row({ in_game: true, game_id: "7" }), game(8), NOW)).toMatchObject({ due: true, reason: "game_finished" })
  })
  it("ventana de relistado vigente → se lista; vencida → no", () => {
    expect(listingDecision(row({ recheck_until: iso(NOW + 60_000) }), { inGame: false, game: null }, NOW)).toMatchObject({ due: true, reason: "recheck" })
    expect(listingDecision(row({ recheck_until: iso(NOW - 1) }), { inGame: false, game: null }, NOW)).toMatchObject({ due: false, reason: "idle" })
  })
  it("barrido de seguridad cada 15 min y ante spectator desconocido o sin estado previo", () => {
    expect(listingDecision(row({ listed_at: iso(NOW - SWEEP_MS) }), { inGame: false, game: null }, NOW).reason).toBe("sweep")
    expect(listingDecision(undefined, { inGame: false, game: null }, NOW).reason).toBe("sweep")
    expect(listingDecision(row(), { inGame: null, game: null }, NOW)).toMatchObject({ due: true, reason: "spectator_unknown" })
  })
  it("rango desactualizado: sin dato o con más de 6 h", () => {
    expect(rankIsStale(undefined, NOW)).toBe(true)
    expect(rankIsStale(row({ rank_checked_at: iso(NOW - RANK_STALE_MS + 1000) }), NOW)).toBe(false)
    expect(rankIsStale(row({ rank_checked_at: iso(NOW - RANK_STALE_MS) }), NOW)).toBe(true)
  })
})
