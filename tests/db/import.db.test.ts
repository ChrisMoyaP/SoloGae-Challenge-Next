import { describe, it, expect, beforeAll, afterAll, vi } from "vitest"
import { NextRequest } from "next/server"
import type { ImportCommitResponse, ImportPreviewResponse } from "@/types/ParticipantImport"
import { blockExternalFetch, cleanupTestData, dbVerified, newRunId, testGameName, testingSql, TEST_TAG } from "./fixtures"

/**
 * RF-62 / RF-64 — Importador CSV contra la rama Neon `testing` REAL (no mocks de BD).
 * Sin llamadas a Riot (verifyRiot = false; fetch bloqueado).
 */
const SECRET = "db-test-admin-import-secret-0123456789abcdef"
const runId = newRunId()
const name = (n: number) => testGameName(runId, n)

async function post(body: unknown, token: string | null = SECRET) {
  const { POST } = await import("@/../app/api/admin/participants/import/route")
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (token !== null) headers.authorization = `Bearer ${token}`
  const res = await POST(new NextRequest("http://localhost/api/admin/participants/import", {
    method: "POST", headers, body: JSON.stringify(body),
  }))
  return { status: res.status, body: (await res.json()) as Record<string, unknown> }
}

const CSV = [
  "riot_id,alias,region,twitch,cuenta_principal,estado",
  `${name(1)}#${TEST_TAG},[test] Sur,LAS,,si,activo`,
  `${name(2)}#${TEST_TAG},[test] Norte,LAN,,si,activo`,
  `${name(3)}#${TEST_TAG},[test] Europa,EUW,,si,activo`,
  `${name(4)}#${TEST_TAG},[test] Norteamérica,NA,,si,inactivo`,
  `${name(5)}#${TEST_TAG},[test] Corea,KR,,si,activo`,
  `${name(1).toUpperCase()}#${TEST_TAG.toLowerCase()},[test] Duplicado,LAS,,,`,
  `${name(6)}#${TEST_TAG},[test] Región mala,XX,,,`,
  `sin-tag,[test] Inválido,LAS,,,`,
].join("\n")

describe.runIf(dbVerified())("@db RF-62 importador CSV (Neon testing)", () => {
  beforeAll(() => {
    vi.stubEnv("ADMIN_IMPORT_SECRET", SECRET)
    blockExternalFetch(vi)
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterAll(async () => {
    vi.unstubAllGlobals()
    await cleanupTestData(runId)
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it("rechaza sin autenticación, con clave inválida y con SNAPSHOT_SECRET", async () => {
    expect((await post({ csv: CSV, mode: "preview" }, null)).status).toBe(401)
    expect((await post({ csv: CSV, mode: "preview" }, "clave-invalida")).status).toBe(401)
    expect((await post({ csv: CSV, mode: "preview" }, process.env.SNAPSHOT_SECRET ?? "")).status).toBe(401)
  })

  it("CSV inválido → 400 con mensaje genérico (sin detalles internos)", async () => {
    const res = await post({ csv: "columna,otra\n1,2", mode: "preview" })
    expect(res.status).toBe(400)
    expect(JSON.stringify(res.body)).not.toMatch(/postgres|neon|stack/i)
  })

  it("previsualiza, importa multirregión, evita duplicados y es idempotente", async () => {
    const preview = (await post({ csv: CSV, mode: "preview" })).body as unknown as ImportPreviewResponse
    expect(preview.summary.valid).toBe(5)
    expect(preview.rows.find((r) => r.alias === "[test] Duplicado")?.status).not.toBe("valid")

    // Confirmar sin importId o sin confirm → rechazado; nada se escribe.
    expect((await post({ csv: CSV, mode: "commit", confirm: false, importId: preview.importId })).status).toBe(400)

    const commit = (await post({ csv: CSV, mode: "commit", confirm: true, importId: preview.importId }))
      .body as unknown as ImportCommitResponse
    expect(commit).toMatchObject({ imported: 5, skipped: 0, errors: [] })

    const sql = await testingSql()
    const rows = (await sql`
      SELECT game_name, alias, region, active, competition_status, prize_eligible FROM participants
      WHERE game_name LIKE ${`zzt${runId}%`} AND tag_line = ${TEST_TAG} ORDER BY game_name`) as {
      game_name: string; region: string; active: boolean; competition_status: string; prize_eligible: boolean
    }[]
    expect(rows.map((r) => r.region)).toEqual(["LA2", "LA1", "EUW1", "NA1", "KR"])
    expect(rows.map((r) => r.active)).toEqual([true, true, true, false, true])
    expect(rows.every((r) => r.competition_status === "active" && r.prize_eligible)).toBe(true)

    // Repetir: la vista previa ahora marca todos como existentes; confirmar no duplica.
    const again = (await post({ csv: CSV, mode: "preview" })).body as unknown as ImportPreviewResponse
    expect(again.summary.valid).toBe(0)
    const commit2 = (await post({ csv: CSV, mode: "commit", confirm: true, importId: again.importId }))
      .body as unknown as ImportCommitResponse
    expect(commit2.imported).toBe(0)
    const [{ n }] = (await sql`SELECT COUNT(*)::int AS n FROM participants WHERE game_name LIKE ${`zzt${runId}%`}`) as { n: number }[]
    expect(n).toBe(5)
  })

  it("la base impide duplicados que difieren solo en mayúsculas (índice participants_riot_id_ci)", async () => {
    const sql = await testingSql()
    await expect(sql`
      INSERT INTO participants (game_name, tag_line, alias, region) VALUES (${name(1).toUpperCase()}, ${TEST_TAG}, '[test] dup', 'LA2')
    `).rejects.toThrow()
    await expect(sql`
      INSERT INTO participants (game_name, tag_line, alias, region) VALUES (${name(9)}, ${TEST_TAG}, '[test] región', 'XX9')
    `).rejects.toThrow() // CHECK participants_region_chk
  })
})
