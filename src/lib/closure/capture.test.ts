import { describe, expect, it } from "vitest"
import { CAPTURE_CONFIRM_GAP_MS, CAPTURE_SETTLE_MS, decideCapture, type ObservationResult, type RiotObservation } from "./capture"
import type { FinalStanding } from "@/types/Closure"

/**
 * RF-C6-14 — Regla de captura del rango definitivo (D1, alternativa B). Datos ficticios.
 */
const END = Date.parse("2027-02-16T00:00:00-03:00")
const MIN = 60_000
const GOLD = { tier: "GOLD", rank: "I", lp: 55, wins: 120, losses: 100 }

function obs(over: Partial<RiotObservation> = {}): ObservationResult {
  return {
    ok: true,
    observation: { activeGame: null, postCloseMatchIds: [], lastPreCloseMatch: { id: "LA2_1", endMs: END - 30 * MIN }, soloQ: GOLD, ...over },
  }
}

const decide = (nowMs: number, result: ObservationResult, previous: FinalStanding | null = null) =>
  decideCapture({ participantId: "p1", eventEndMs: END, nowMs, previous, result })

describe("RF-C6-14 — decideCapture", () => {
  it("primera lectura → observed; segunda idéntica tras el intervalo → captured", () => {
    const first = decide(END + 20 * MIN, obs())
    expect(first.status).toBe("observed")
    expect(first.soloQ).toEqual(GOLD)
    const early = decide(END + 25 * MIN, obs(), first)
    expect(early.status).toBe("observed")
    expect(early.reason).toMatch(/confirmación está disponible/)
    const second = decide(END + 20 * MIN + CAPTURE_CONFIRM_GAP_MS, obs(), first)
    expect(second.status).toBe("captured")
    expect(second.capturedAt).toBe(new Date(END + 20 * MIN + CAPTURE_CONFIRM_GAP_MS).toISOString())
  })

  it("si el rango cambia entre lecturas, registra una nueva primera lectura (no confirma)", () => {
    const first = decide(END + 20 * MIN, obs())
    const changed = decide(END + 40 * MIN, obs({ soloQ: { ...GOLD, lp: 74, wins: 121 } }), first)
    expect(changed.status).toBe("observed")
    expect(changed.soloQ?.lp).toBe(74)
    expect(changed.observedAt).toBe(new Date(END + 40 * MIN).toISOString())
  })

  it("partida de SoloQ iniciada ANTES del cierre en curso → pending_game", () => {
    const r = decide(END + 5 * MIN, obs({ activeGame: { queueId: 420, startMs: END - 10 * MIN } }))
    expect(r.status).toBe("pending_game")
  })

  it("partida de SoloQ iniciada DESPUÉS del cierre → needs_review (sin reconstruir LP)", () => {
    const first = decide(END + 20 * MIN, obs())
    const r = decide(END + 50 * MIN, obs({ activeGame: { queueId: 420, startMs: END + 45 * MIN } }), first)
    expect(r.status).toBe("needs_review")
    // Conserva la lectura previa como evidencia, no la posterior al cierre.
    expect(r.soloQ).toEqual(GOLD)
  })

  it("partida en curso de otra cola (no SoloQ) no bloquea la captura", () => {
    expect(decide(END + 20 * MIN, obs({ activeGame: { queueId: 450, startMs: END + 5 * MIN } })).status).toBe("observed")
  })

  it("partidas de SoloQ terminadas después del cierre → needs_review", () => {
    const r = decide(END + 90 * MIN, obs({ postCloseMatchIds: ["LA2_9"], soloQ: { ...GOLD, lp: 75 } }))
    expect(r.status).toBe("needs_review")
    expect(r.reason).toMatch(/1 partida/)
    expect(r.soloQ).toBeNull()
  })

  it("última partida previa al cierre recién terminada → espera a que Riot actualice el LP", () => {
    const r = decide(END + 20 * MIN, obs({ lastPreCloseMatch: { id: "LA2_2", endMs: END + 20 * MIN - CAPTURE_SETTLE_MS + MIN } }))
    expect(r.status).toBe("pending_game")
  })

  it("una partida previa al cierre que terminó tarde se captura después de su término", () => {
    const lastEnd = END + 35 * MIN
    const r = decide(lastEnd + CAPTURE_SETTLE_MS, obs({ lastPreCloseMatch: { id: "LA2_3", endMs: lastEnd } }))
    expect(r.status).toBe("observed")
    expect(r.lastMatchId).toBe("LA2_3")
  })

  it("sin clasificación en SoloQ también se confirma (dato válido)", () => {
    const first = decide(END + 20 * MIN, obs({ soloQ: null, lastPreCloseMatch: null }))
    const second = decide(END + 20 * MIN + CAPTURE_CONFIRM_GAP_MS, obs({ soloQ: null, lastPreCloseMatch: null }), first)
    expect(second.status).toBe("captured")
    expect(second.soloQ).toBeNull()
  })

  it("errores: transitorio → error (reintentable, conserva observed); permanente → needs_review", () => {
    const transient: ObservationResult = { ok: false, permanent: false, reason: "Riot respondió 503" }
    expect(decide(END + 20 * MIN, transient).status).toBe("error")
    const first = decide(END + 20 * MIN, obs())
    expect(decide(END + 40 * MIN, transient, first).status).toBe("observed")
    expect(decide(END + 20 * MIN, { ok: false, permanent: true, reason: "Sin PUUID" }).status).toBe("needs_review")
  })

  it("una captura definitiva (captured o manual) nunca cambia: proceso idempotente", () => {
    const first = decide(END + 20 * MIN, obs())
    const captured = decide(END + 20 * MIN + CAPTURE_CONFIRM_GAP_MS, obs(), first)
    const later = decide(END + 5 * 60 * MIN, obs({ postCloseMatchIds: ["LA2_9"], soloQ: { ...GOLD, lp: 99 } }), captured)
    expect(later).toBe(captured)
    const manual: FinalStanding = { ...captured, status: "manual", evidence: "VOD revisado" }
    expect(decide(END + 6 * 60 * MIN, obs({ soloQ: null }), manual)).toBe(manual)
  })

  it("antes del fin del torneo no captura", () => {
    expect(decide(END - MIN, obs()).status).toBe("error")
  })
})
