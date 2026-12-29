import { connectVerifiedTestingDb } from "../../scripts/testing-db/connection.mjs"

/**
 * RF-64 — Datos FICTICIOS para la rama Neon `testing`.
 *
 * Identificación: todo participante de prueba tiene `game_name` = `zzt<runId><n>` y
 * `tag_line` = `TST`, y todo matchId `TST1_<n>` (prefijo de plataforma inexistente).
 * La limpieza borra SOLO filas que cumplen esos patrones: nunca hace limpiezas generales.
 * No se usan cuentas reales, PUUID reales ni llamadas a Riot.
 */
export const TEST_TAG = "TST"
export const TEST_NAME_PREFIX = "zzt"

export const dbVerified = () => process.env.SOLOGAE_DB_VERIFIED === "1"

export async function testingSql() {
  return (await connectVerifiedTestingDb()).sql
}

/** 6 caracteres base36: distingue ejecuciones (y evita duplicados entre ellas). */
export function newRunId(): string {
  return Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, "0")
}

export const testGameName = (runId: string, n: number) => `${TEST_NAME_PREFIX}${runId}${String(n).padStart(2, "0")}`

/** matchId ficticio con prefijo de plataforma inexistente (TST1) y secuencia por ejecución. */
export function testMatchId(runId: string, n: number): string {
  return `TST1_${parseInt(runId, 36)}${String(n).padStart(5, "0")}`
}

export interface TestParticipantSpec {
  n: number
  alias: string
  region?: string
  twitch?: string | null
  active?: boolean
  competitionStatus?: "active" | "withdrawn" | "suspended" | "disqualified"
  prizeEligible?: boolean
}

export async function insertTestParticipants(runId: string, specs: TestParticipantSpec[]): Promise<Map<number, string>> {
  const sql = await testingSql()
  const ids = new Map<number, string>()
  for (const s of specs) {
    const [row] = (await sql`
      INSERT INTO participants (game_name, tag_line, alias, twitch_username, active, region, puuid, competition_status, prize_eligible)
      VALUES (${testGameName(runId, s.n)}, ${TEST_TAG}, ${s.alias}, ${s.twitch ?? null}, ${s.active ?? true},
              ${s.region ?? "LA2"}, ${`puuid-ficticio-${runId}-${s.n}`}, ${s.competitionStatus ?? "active"}, ${s.prizeEligible ?? true})
      RETURNING id
    `) as { id: string }[]
    ids.set(s.n, row.id)
  }
  return ids
}

export interface TestMatchSpec {
  participantId: string
  matchId: string
  ts: number
  win: boolean
  kills: number
  deaths: number
  assists: number
  champion?: string
  duration?: number
}

/** Inserta con la misma cláusula ON CONFLICT que la ingesta real (idempotente). */
export async function insertTestMatches(rows: TestMatchSpec[]): Promise<number> {
  const sql = await testingSql()
  let inserted = 0
  for (const r of rows) {
    const res = (await sql`
      INSERT INTO match_participants (
        match_id, participant_id, game_start_timestamp, game_duration, champion_name, win,
        kills, deaths, assists, team_id, team_position, total_minions_killed, participants_json
      ) VALUES (
        ${r.matchId}, ${r.participantId}, ${r.ts}, ${r.duration ?? 1800}, ${r.champion ?? "Ahri"}, ${r.win},
        ${r.kills}, ${r.deaths}, ${r.assists}, 100, 'MIDDLE', 180, '[]'::jsonb
      )
      ON CONFLICT (match_id, participant_id) DO NOTHING
      RETURNING match_id
    `) as unknown[]
    inserted += res.length
  }
  return inserted
}

/** Borra SOLO los datos ficticios de una ejecución (o de todas si runId = ""). */
export async function cleanupTestData(runId: string): Promise<void> {
  const sql = await testingSql()
  const pattern = `${TEST_NAME_PREFIX}${runId}%`
  await sql`DELETE FROM match_participants WHERE participant_id IN (SELECT id FROM participants WHERE game_name LIKE ${pattern} AND tag_line = ${TEST_TAG})`
  await sql`DELETE FROM rank_snapshots WHERE participant_id IN (SELECT id FROM participants WHERE game_name LIKE ${pattern} AND tag_line = ${TEST_TAG})`
  await sql`DELETE FROM participant_sanctions WHERE participant_id IN (SELECT id FROM participants WHERE game_name LIKE ${pattern} AND tag_line = ${TEST_TAG})`
  await sql`DELETE FROM participants WHERE game_name LIKE ${pattern} AND tag_line = ${TEST_TAG}`
}

/**
 * Bloquea el tráfico externo (Riot, Twitch…) pero deja pasar el driver HTTP de Neon,
 * que también usa fetch. Devuelve el mock para inspeccionar llamadas bloqueadas.
 */
export function blockExternalFetch(vi: typeof import("vitest").vi) {
  const realFetch = globalThis.fetch
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    if (new URL(url).hostname.endsWith(".neon.tech")) return realFetch(input, init)
    return Promise.reject(new Error("red externa prohibida en pruebas @db"))
  })
  vi.stubGlobal("fetch", mock)
  return mock
}
