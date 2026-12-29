import { describe, expect, it } from "vitest"
import { evaluateSync, parseSyncError, SYNC_STALE_AFTER_MS } from "./syncStatusShared"

/** RF-75 — Reglas de la sincronización individual. */
describe("evaluateSync (RF-75)", () => {
  const NOW = Date.parse("2027-01-31T12:00:00Z")
  const base = { lastAttemptMs: NOW - 3_600_000, lastSuccessMs: NOW - 3_600_000, lastError: null, lastMatchMs: NOW - 10 * 86_400_000, lastSnapshotDate: "2027-01-30" }

  it("al día aunque la última partida sea antigua (no se confunde partida con actualización)", () => {
    expect(evaluateSync(base, NOW)).toMatchObject({ source: "registro", stale: false })
  })

  it("desactualizado: sin éxito por más del umbral, sin éxito nunca o con error vigente", () => {
    expect(evaluateSync({ ...base, lastSuccessMs: NOW - SYNC_STALE_AFTER_MS - 1 }, NOW).stale).toBe(true)
    expect(evaluateSync({ ...base, lastSuccessMs: NOW - SYNC_STALE_AFTER_MS }, NOW).stale).toBe(false)
    expect(evaluateSync({ ...base, lastSuccessMs: null, lastError: "puuid_unresolved" }, NOW).stale).toBe(true)
    expect(evaluateSync({ ...base, lastError: "detail_pending" }, NOW).stale).toBe(true)
  })

  it("sin registros: source none y no se marca desactualizado; estimación global explícita", () => {
    expect(evaluateSync({ ...base, lastAttemptMs: null, lastSuccessMs: null }, NOW)).toMatchObject({ source: "none", stale: false })
    expect(evaluateSync({ ...base, lastAttemptMs: null, source: "global" }, NOW).source).toBe("global")
  })

  it("solo acepta códigos de error conocidos (nunca texto libre de Riot)", () => {
    expect(parseSyncError("list_failed")).toBe("list_failed")
    expect(parseSyncError("Riot dijo: secreto")).toBeNull()
  })
})
