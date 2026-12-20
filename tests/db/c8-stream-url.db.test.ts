import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { blockExternalFetch, cleanupTestData, dbVerified, insertTestParticipants, newRunId, testingSql } from "./fixtures"

/**
 * Ciclo 8 (RF-C8-02) — Migración 2027-02-c8-stream-url.sql en la base aislada: columna `stream_url`
 * aditiva, CHECK del enlace canónico, `twitch_username` intacto y lectura compatible de la ruta de directos.
 */
const runId = newRunId()
let ids: Map<number, string>

describe.runIf(dbVerified())("@db Ciclo 8 stream_url (Neon aislada)", () => {
  beforeAll(async () => {
    blockExternalFetch(vi)
    ids = await insertTestParticipants(runId, [{ n: 1, alias: "[test] C8 A", twitch: "canal_c8_viejo" }, { n: 2, alias: "[test] C8 B" }])
  })

  afterAll(async () => {
    await cleanupTestData(runId)
  })

  it("la columna existe, es opcional y la columna histórica se conserva", async () => {
    const sql = await testingSql()
    const cols = (await sql`
      SELECT column_name, is_nullable FROM information_schema.columns
      WHERE table_name = 'participants' AND column_name IN ('stream_url', 'twitch_username') ORDER BY column_name
    `) as { column_name: string; is_nullable: string }[]
    expect(cols).toEqual([{ column_name: "stream_url", is_nullable: "YES" }, { column_name: "twitch_username", is_nullable: "YES" }])
  })

  it("acepta enlaces canónicos de Twitch, Kick y YouTube y rechaza cualquier otro valor", async () => {
    const sql = await testingSql()
    const id = ids.get(2)!
    for (const url of ["https://www.twitch.tv/canal_c8", "https://kick.com/canal-c8", "https://www.youtube.com/@canal.c8", null]) {
      await sql`UPDATE participants SET stream_url = ${url} WHERE id = ${id}`
    }
    for (const bad of ["http://www.twitch.tv/canal_c8", "https://example.com/x", "RETIRADO", `https://kick.com/${"a".repeat(120)}`]) {
      await expect(sql`UPDATE participants SET stream_url = ${bad} WHERE id = ${id}`).rejects.toThrow(/participants_stream_url_chk/)
    }
  })

  it("lectura de la ruta de directos: stream_url NULL conserva el usuario de Twitch heredado", async () => {
    const sql = await testingSql()
    const [row] = (await sql`
      SELECT twitch_username, to_jsonb(participants) ->> 'stream_url' AS stream_url, to_jsonb(participants) ->> 'competition_status' AS competition_status
      FROM participants WHERE id = ${ids.get(1)!}
    `) as { twitch_username: string; stream_url: string | null; competition_status: string }[]
    expect(row).toEqual({ twitch_username: "canal_c8_viejo", stream_url: null, competition_status: "active" })
  })
})
