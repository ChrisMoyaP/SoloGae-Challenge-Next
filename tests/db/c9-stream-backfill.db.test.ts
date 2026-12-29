import { readFileSync } from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { splitSqlStatements } from "../../scripts/testing-db/connection.mjs"
import { blockExternalFetch, dbVerified, newRunId, testingSql } from "./fixtures"

/**
 * Ciclo 9 — Ensayo de la migración de datos de streaming en la base aislada:
 *   scripts/sql/data/2027-01-c9-01-stream-url-backfill.sql   (respaldo + RETIRADO → withdrawn + traspaso)
 *   scripts/sql/data/2027-02-c9-02-drop-twitch-username.sql  (eliminación protegida)
 * Todo corre en un esquema temporal propio (copia de la estructura de `participants`), con
 * `SET LOCAL search_path` dentro de una transacción: el esquema `public` de pruebas no se modifica.
 */
const runId = newRunId()
const schema = `c9t_${runId}`
type Sql = Awaited<ReturnType<typeof testingSql>>
let sql: Sql

const fileStatements = (rel: string) => splitSqlStatements(readFileSync(path.join(process.cwd(), rel), "utf8")) as string[]
const BACKFILL = "scripts/sql/data/2027-01-c9-01-stream-url-backfill.sql"
const DROP = "scripts/sql/data/2027-02-c9-02-drop-twitch-username.sql"

/** Ejecuta sentencias en el esquema temporal (una transacción); devuelve el resultado de la última. */
async function inSchema(statements: string[]): Promise<Record<string, unknown>[]> {
  const results = await sql.transaction((txn) => [txn.query(`SET LOCAL search_path TO ${schema}`), ...statements.map((s) => txn.query(s))])
  return results[results.length - 1] as Record<string, unknown>[]
}

interface Row { alias: string; twitch_username?: string | null; stream_url: string | null; competition_status: string }
const rows = async (): Promise<Map<string, Row>> =>
  new Map((await inSchema(["SELECT alias, to_jsonb(p) ->> 'twitch_username' AS twitch_username, stream_url, competition_status FROM participants p ORDER BY alias"]) as unknown as Row[]).map((r) => [r.alias, r]))

const CASES: [alias: string, twitch: string | null, status: string, streamUrl: string | null][] = [
  ["c1-usuario", "Canal_Uno", "active", null],
  ["c2-enlace", "https://www.twitch.tv/OtroCanal/", "active", null],
  ["c3-arroba", "@arroba_canal", "suspended", null],
  ["c4-retirado", "RETIRADO", "active", null],
  ["c5-retirado-dq", "retirado ", "disqualified", null],
  ["c6-invalido", "abc", "active", null],
  ["c7-con-enlace", "canal_siete", "active", "https://kick.com/canal-siete"],
  ["c8-sin-canal", null, "active", null],
]

describe.runIf(dbVerified())("@db Ciclo 9 traspaso twitch_username → stream_url (Neon aislada, esquema temporal)", () => {
  beforeAll(async () => {
    blockExternalFetch(vi)
    sql = await testingSql()
    await sql.query(`CREATE SCHEMA ${schema}`)
    await sql.query(`CREATE TABLE ${schema}.participants (LIKE public.participants INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`)
    for (const [alias, twitch, status, url] of CASES) {
      await sql.query(
        `INSERT INTO ${schema}.participants (game_name, tag_line, alias, twitch_username, stream_url, active, region, competition_status)
         VALUES ($1, 'TST', $2, $3, $4, true, 'LA2', $5)`,
        [`zzt${runId}${alias}`, alias, twitch, url, status],
      )
    }
  })

  afterAll(async () => {
    if (sql) await sql.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
  })

  it("respaldo, RETIRADO → retirado y traspaso sin perder enlaces; idempotente", async () => {
    await inSchema(fileStatements(BACKFILL))
    const first = await rows()
    await inSchema(fileStatements(BACKFILL)) // segunda ejecución: sin cambios
    expect(await rows()).toEqual(first)

    expect(first.get("c1-usuario")).toMatchObject({ stream_url: "https://www.twitch.tv/canal_uno", twitch_username: "Canal_Uno" })
    expect(first.get("c2-enlace")?.stream_url).toBe("https://www.twitch.tv/otrocanal")
    expect(first.get("c3-arroba")).toMatchObject({ stream_url: "https://www.twitch.tv/arroba_canal", competition_status: "suspended" })
    expect(first.get("c4-retirado")).toMatchObject({ competition_status: "withdrawn", twitch_username: null, stream_url: null })
    expect(first.get("c5-retirado-dq")).toMatchObject({ competition_status: "disqualified", twitch_username: null })
    expect(first.get("c6-invalido")).toMatchObject({ stream_url: null, twitch_username: "abc" }) // revisión manual
    expect(first.get("c7-con-enlace")?.stream_url).toBe("https://kick.com/canal-siete") // nunca se sobrescribe
    expect(first.get("c8-sin-canal")).toMatchObject({ stream_url: null, twitch_username: null })

    // El respaldo conserva los valores originales (incluido el marcador RETIRADO).
    const backup = await inSchema(["SELECT alias, twitch_username FROM participants_c9_backup ORDER BY alias"])
    expect(backup).toHaveLength(CASES.length)
    expect(backup.find((b) => b.alias === "c4-retirado")?.twitch_username).toBe("RETIRADO")

    // La verificación del paso 4 señala solo el caso que requiere revisión manual.
    const pending = await inSchema([fileStatements(BACKFILL).at(-1)!])
    expect(pending.map((r) => r.alias)).toEqual(["c6-invalido"])
  })

  it("la eliminación se niega mientras quedan datos sin traspasar y luego elimina la columna", async () => {
    await expect(inSchema(fileStatements(DROP))).rejects.toThrow(/0 marcadores RETIRADO y 1 usuarios sin stream_url/)
    expect((await rows()).get("c6-invalido")?.twitch_username).toBe("abc")

    // Resolución manual del caso pendiente (la organización decide; aquí: sin canal).
    await inSchema(["UPDATE participants SET twitch_username = NULL WHERE alias = 'c6-invalido'"])
    await inSchema(fileStatements(DROP))
    await inSchema(fileStatements(DROP)) // idempotente: ya no existe
    const cols = await sql.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'participants' AND column_name IN ('twitch_username', 'stream_url')",
      [schema],
    )
    expect(cols).toEqual([{ column_name: "stream_url" }])
  })

  it("las consultas de la aplicación funcionan sin twitch_username", async () => {
    // Misma expresión que el ranking y /api/participants (src/lib/leaderboardServer.ts).
    const ranking = await inSchema([
      "SELECT alias, COALESCE(to_jsonb(participants) ->> 'twitch_username', substring(to_jsonb(participants) ->> 'stream_url' from '^https://www\\.twitch\\.tv/([a-z0-9_]+)$'), '') AS twitch FROM participants WHERE active = true ORDER BY alias",
    ])
    const twitch = new Map(ranking.map((r) => [r.alias, r.twitch]))
    expect(twitch.get("c1-usuario")).toBe("canal_uno")
    expect(twitch.get("c7-con-enlace")).toBe("")
    expect(twitch.get("c4-retirado")).toBe("")
    // Lectura de directos (app/api/twitch/live/route.ts).
    const live = await inSchema([
      "SELECT alias, to_jsonb(participants) ->> 'twitch_username' AS twitch_username, to_jsonb(participants) ->> 'stream_url' AS stream_url, to_jsonb(participants) ->> 'competition_status' AS competition_status FROM participants WHERE active = true",
    ])
    expect(live).toHaveLength(CASES.length)
    expect(live.every((r) => r.twitch_username === null)).toBe(true)
  })
})
