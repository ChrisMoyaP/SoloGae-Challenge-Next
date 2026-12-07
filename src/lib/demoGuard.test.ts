import { describe, expect, it } from "vitest"
import { demoBlock } from "./demoGuard"

/** RF-101 — Bloqueos del modo DEMO (solo lectura). */
describe("demoBlock", () => {
  it("bloquea procesos, administración, importador y páginas de administración", () => {
    for (const p of ["/api/setup", "/api/snapshot", "/api/ingest-matches", "/api/match-debug", "/api/admin/participants/import"]) {
      expect(demoBlock(p, "GET")?.status, p).toBe(403)
    }
    expect(demoBlock("/admin/importar-participantes", "GET")?.status).toBe(404)
    expect(demoBlock("/admin", "GET")?.status).toBe(404)
  })

  it("bloquea cualquier escritura y permite las consultas públicas", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) expect(demoBlock("/api/leaderboard", m)?.status, m).toBe(403)
    for (const p of ["/api/leaderboard", "/api/snapshots", "/api/twitch/live", "/api/player/history"]) expect(demoBlock(p, "GET"), p).toBeNull()
    expect(demoBlock("/ranking", "GET")).toBeNull()
  })

  it("respuestas con noindex", () => {
    expect(demoBlock("/api/setup", "GET")?.headers.get("X-Robots-Tag")).toBe("noindex, nofollow")
  })
})
