import { describe, expect, it } from "vitest"
import { approveBaseline, BaselineError, decideBaseline, getBaselineSummary, isRetryable, resolveBaseline, resolveParticipantBaseline } from "./baseline"
import { makeMemoryOps, participant } from "./testUtils"
import type { BaselineRecord } from "@/types/Ops"

const START = Date.parse("2027-01-15T00:00:00-03:00")
const CAPTURE = Date.parse("2027-01-15T00:07:00-03:00")
const SOLOQ = { tier: "GOLD", rank: "II", lp: 40, wins: 10, losses: 8 }
const decide = (result: Parameters<typeof decideBaseline>[0]["result"], previous?: BaselineRecord) =>
  decideBaseline({ eventKey: "ev", participantId: "p1", startMs: START, captureMs: CAPTURE, previous, result })

describe("REQ-RF-C7-04 línea base", () => {
  it("sin partidas desde el inicio → captured con la hora REAL (no 00:00)", () => {
    const r = decide({ ok: true, soloQ: SOLOQ, matchesSinceStart: 0, lastPreStartMatchEndMs: START - 60_000 })!
    expect(r.status).toBe("captured")
    expect(r.capturedAt).toBe(new Date(CAPTURE).toISOString())
    expect(r.reason).toContain("00:07")
    expect(r.reason).toContain("No es una lectura en el instante exacto del inicio")
    expect(r).toMatchObject({ tier: "GOLD", rank: "II", lp: 40, attempts: 1 })
  })

  it("partida SoloQ entre el inicio y la captura → needs_review (no se reconstruye el LP)", () => {
    const r = decide({ ok: true, soloQ: SOLOQ, matchesSinceStart: 1, lastPreStartMatchEndMs: null })!
    expect(r.status).toBe("needs_review")
    expect(r.reason).toContain("no se reconstruye")
  })

  it("partida iniciada antes del inicio que terminó después → needs_review", () => {
    expect(decide({ ok: true, soloQ: SOLOQ, matchesSinceStart: 0, lastPreStartMatchEndMs: START + 5 * 60_000 })!.status).toBe("needs_review")
  })

  it("Riot falla → error (reintentable) y suma intentos", () => {
    const first = decide({ ok: false, reason: "Riot respondió 503" })!
    expect(first.status).toBe("error")
    expect(isRetryable(first)).toBe(true)
    const second = decide({ ok: false, reason: "error de red" }, first)!
    expect(second.attempts).toBe(2)
  })

  it("solo reintenta pendientes/errores; captured, needs_review y bloqueadas no", () => {
    const captured = decide({ ok: true, soloQ: SOLOQ, matchesSinceStart: 0, lastPreStartMatchEndMs: null })!
    expect(isRetryable(undefined)).toBe(true)
    expect(isRetryable(captured)).toBe(false)
    expect(isRetryable({ ...captured, status: "needs_review" })).toBe(false)
    expect(isRetryable({ ...captured, status: "error", locked: true })).toBe(false)
    expect(decide({ ok: true, soloQ: SOLOQ, matchesSinceStart: 0, lastPreStartMatchEndMs: null }, captured)).toBeNull()
  })

  it("resolución manual exige evidencia y no aplica a filas bloqueadas o capturadas", () => {
    const review = decide({ ok: true, soloQ: SOLOQ, matchesSinceStart: 2, lastPreStartMatchEndMs: null })!
    const base = { eventKey: "ev", participantId: "p1", soloQ: SOLOQ, nowMs: CAPTURE, actor: "Org" }
    expect(resolveBaseline({ ...base, previous: review, evidence: "corta" })).toMatchObject({ status: 400 })
    const ok = resolveBaseline({ ...base, previous: review, evidence: "Historial revisado: LP 40 al inicio." })
    expect(ok).toMatchObject({ status: "captured", evidence: "Historial revisado: LP 40 al inicio." })
    expect(resolveBaseline({ ...base, previous: { ...review, locked: true }, evidence: "x".repeat(20) })).toMatchObject({ status: 409 })
  })

  it("aprobación: exige todo captured, bloquea las filas y es idempotente", async () => {
    const { repo, ctl } = makeMemoryOps({ participants: [participant("p1"), participant("p2")] })
    await repo.saveBaseline(decide({ ok: true, soloQ: SOLOQ, matchesSinceStart: 0, lastPreStartMatchEndMs: null })!)
    await repo.saveBaseline({ ...decide({ ok: true, soloQ: SOLOQ, matchesSinceStart: 1, lastPreStartMatchEndMs: null })!, participantId: "p2" })
    await expect(approveBaseline(repo, "ev", "Org", ctl.now)).rejects.toMatchObject({ status: 409 })
    await expect(approveBaseline(repo, "ev", "x", ctl.now)).rejects.toBeInstanceOf(BaselineError)

    await resolveParticipantBaseline(repo, "ev", { gameName: "gamep2", tagLine: "las", soloQ: SOLOQ, evidence: "Revisión con OP.GG y match-v5.", actor: "Org" }, ctl.now)
    const first = await approveBaseline(repo, "ev", "Org", ctl.now)
    expect(first.alreadyApproved).toBe(false)
    expect(first.summary).toMatchObject({ approved: true, approvedBy: "Org" })
    expect((await approveBaseline(repo, "ev", "Otro", ctl.now + 1000)).alreadyApproved).toBe(true)
    // Bloqueada: no admite resoluciones posteriores.
    await expect(resolveParticipantBaseline(repo, "ev", { gameName: "GameP1", tagLine: "LAS", soloQ: null, evidence: "intento posterior", actor: "Org" }, ctl.now)).rejects.toMatchObject({ status: 409 })
  })

  it("resumen: participantes sin fila cuentan como missing", async () => {
    const { repo } = makeMemoryOps({ participants: [participant("p1")] })
    const s = await getBaselineSummary(repo, "ev")
    expect(s.counts.missing).toBe(1)
    expect(s.approved).toBe(false)
    await expect(resolveParticipantBaseline(repo, "ev", { gameName: "Nadie", tagLine: "LAS", soloQ: null, evidence: "x".repeat(20), actor: "Org" }, 0)).rejects.toMatchObject({ status: 404 })
  })
})
