import type { ClosurePool, ClosureRecord, FinalStanding, SoloQSnapshot } from "@/types/Closure"
import type { ChallengesResponse } from "@/types/Challenges"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import type { PrizeCategoryId } from "@/constants/prizes"
import type { CategoryAmountStatus } from "@/lib/prizeAllocation"

/**
 * RF-C6-14 / RF-C6-15 — Persistencia del cierre (tablas de scripts/sql/2026-12-c6-tournament-closure.sql).
 *
 * Dos implementaciones con el mismo contrato:
 *  - SQL (Neon): producción y rama aislada de pruebas.
 *  - Memoria: modo simulación (`pnpm dev:mock`), sin conexiones.
 * Las capturas definitivas ("captured", "manual") nunca se sobrescriben (lo garantiza cada
 * implementación, no solo quien llama).
 */

/** Resultado de una categoría en los resultados congelados. */
export interface FrozenCategoryResult {
  id: PrizeCategoryId
  outcome: string
  winners: { key: string; alias: string; amount: number }[]
  base: number
  final: number
  status: CategoryAmountStatus
}

/** Resultados definitivos calculados en el servidor al aprobar el cierre (inmutables). */
export interface FrozenResults {
  version: 1
  eventKey: string
  computedAt: string
  pool: ClosurePool & { total: number; entryFee: number }
  /** Ranking congelado (rango definitivo de cada participante, sin datos en vivo). */
  leaderboard: ParticipantRow[]
  /** Clasificaciones congeladas (partidas iniciadas dentro del periodo, al momento de aprobar). */
  challenges: ChallengesResponse
  categories: FrozenCategoryResult[]
  assigned: number
  pending: number
}

export interface StoredResults {
  computedAt: string
  payloadHash: string
  payload: FrozenResults
}

export interface ClosureParticipant {
  id: string
  alias: string
  gameName: string
  tagLine: string
  puuid: string | null
  region: string | null
}

export interface ClosureRepository {
  getClosure(eventKey: string): Promise<ClosureRecord | null>
  /** Crea el cierre en estado "capturing" si no existe (idempotente) y lo devuelve. */
  startClosure(eventKey: string, eventEnd: string): Promise<ClosureRecord>
  listParticipants(): Promise<ClosureParticipant[]>
  listStandings(eventKey: string): Promise<FinalStanding[]>
  /** Guarda la captura; no modifica una captura definitiva existente. */
  saveStanding(eventKey: string, standing: FinalStanding): Promise<void>
  getResults(eventKey: string): Promise<StoredResults | null>
  /** Inserta los resultados si no existen y devuelve los almacenados (idempotente). */
  saveResults(eventKey: string, results: StoredResults): Promise<StoredResults>
  /** Marca el cierre como aprobado solo si estaba en captura; devuelve el registro vigente. */
  markApproved(eventKey: string, approvedAt: string, approvedBy: string): Promise<ClosureRecord | null>
}

// ─────────────────────────────── SQL (Neon) ───────────────────────────────

type SqlTag = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>

interface ClosureRow {
  event_key: string
  status: ClosureRecord["status"]
  event_end: string | Date
  started_at: string | Date
  approved_at: string | Date | null
  approved_by: string | null
}

interface StandingRow {
  participant_id: string
  status: FinalStanding["status"]
  tier: string | null
  rank: string | null
  lp: number | null
  wins: number | null
  losses: number | null
  last_match_id: string | null
  last_match_end: string | number | null
  observed_at: string | Date | null
  captured_at: string | Date | null
  reason: string | null
  evidence: string | null
}

const isoOrNull = (v: string | Date | null) => (v === null ? null : new Date(v).toISOString())

function toClosure(r: ClosureRow): ClosureRecord {
  return {
    eventKey: r.event_key, status: r.status, eventEnd: new Date(r.event_end).toISOString(),
    startedAt: new Date(r.started_at).toISOString(), approvedAt: isoOrNull(r.approved_at), approvedBy: r.approved_by,
  }
}

function toStanding(r: StandingRow): FinalStanding {
  const soloQ: SoloQSnapshot | null = r.tier
    ? { tier: r.tier, rank: r.rank ?? "", lp: Number(r.lp ?? 0), wins: Number(r.wins ?? 0), losses: Number(r.losses ?? 0) }
    : null
  return {
    participantId: r.participant_id, status: r.status, soloQ, lastMatchId: r.last_match_id,
    lastMatchEnd: r.last_match_end === null ? null : Number(r.last_match_end),
    observedAt: isoOrNull(r.observed_at), capturedAt: isoOrNull(r.captured_at), reason: r.reason, evidence: r.evidence,
  }
}

export function sqlClosureRepository(sql: SqlTag): ClosureRepository {
  const closureRow = async (eventKey: string) => {
    const rows = (await sql`
      SELECT event_key, status, event_end, started_at, approved_at, approved_by
      FROM tournament_closures WHERE event_key = ${eventKey}
    `) as ClosureRow[]
    return rows[0] ? toClosure(rows[0]) : null
  }
  return {
    getClosure: closureRow,
    async startClosure(eventKey, eventEnd) {
      await sql`
        INSERT INTO tournament_closures (event_key, status, event_end)
        VALUES (${eventKey}, 'capturing', ${eventEnd}::timestamptz)
        ON CONFLICT (event_key) DO NOTHING
      `
      const c = await closureRow(eventKey)
      if (!c) throw new Error("No se pudo registrar el cierre")
      return c
    },
    async listParticipants() {
      const rows = (await sql`
        SELECT id, alias, game_name, tag_line, puuid, to_jsonb(participants) ->> 'region' AS region
        FROM participants WHERE active = true ORDER BY created_at ASC
      `) as { id: string; alias: string; game_name: string; tag_line: string; puuid: string | null; region: string | null }[]
      return rows.map((r) => ({ id: r.id, alias: r.alias, gameName: r.game_name, tagLine: r.tag_line, puuid: r.puuid, region: r.region }))
    },
    async listStandings(eventKey) {
      const rows = (await sql`
        SELECT participant_id, status, tier, rank, lp, wins, losses, last_match_id, last_match_end,
               observed_at, captured_at, reason, evidence
        FROM tournament_final_standings WHERE event_key = ${eventKey}
      `) as StandingRow[]
      return rows.map(toStanding)
    },
    async saveStanding(eventKey, s) {
      await sql`
        INSERT INTO tournament_final_standings
          (event_key, participant_id, status, tier, rank, lp, wins, losses, last_match_id, last_match_end,
           observed_at, captured_at, reason, evidence, updated_at)
        VALUES
          (${eventKey}, ${s.participantId}, ${s.status}, ${s.soloQ?.tier ?? null}, ${s.soloQ?.rank ?? null},
           ${s.soloQ?.lp ?? null}, ${s.soloQ?.wins ?? null}, ${s.soloQ?.losses ?? null}, ${s.lastMatchId},
           ${s.lastMatchEnd}, ${s.observedAt}, ${s.capturedAt}, ${s.reason}, ${s.evidence}, NOW())
        ON CONFLICT (event_key, participant_id) DO UPDATE SET
          status = EXCLUDED.status, tier = EXCLUDED.tier, rank = EXCLUDED.rank, lp = EXCLUDED.lp,
          wins = EXCLUDED.wins, losses = EXCLUDED.losses, last_match_id = EXCLUDED.last_match_id,
          last_match_end = EXCLUDED.last_match_end, observed_at = EXCLUDED.observed_at,
          captured_at = EXCLUDED.captured_at, reason = EXCLUDED.reason, evidence = EXCLUDED.evidence,
          updated_at = NOW()
        WHERE tournament_final_standings.status NOT IN ('captured', 'manual')
      `
    },
    async getResults(eventKey) {
      const rows = (await sql`
        SELECT computed_at, payload_hash, payload FROM tournament_results WHERE event_key = ${eventKey}
      `) as { computed_at: string | Date; payload_hash: string; payload: FrozenResults }[]
      const r = rows[0]
      return r ? { computedAt: new Date(r.computed_at).toISOString(), payloadHash: r.payload_hash, payload: r.payload } : null
    },
    async saveResults(eventKey, results) {
      await sql`
        INSERT INTO tournament_results (event_key, computed_at, payload, payload_hash)
        VALUES (${eventKey}, ${results.computedAt}::timestamptz, ${JSON.stringify(results.payload)}::jsonb, ${results.payloadHash})
        ON CONFLICT (event_key) DO NOTHING
      `
      const stored = await this.getResults(eventKey)
      if (!stored) throw new Error("No se pudieron guardar los resultados")
      return stored
    },
    async markApproved(eventKey, approvedAt, approvedBy) {
      await sql`
        UPDATE tournament_closures
        SET status = 'approved', approved_at = ${approvedAt}::timestamptz, approved_by = ${approvedBy}, updated_at = NOW()
        WHERE event_key = ${eventKey} AND status = 'capturing'
      `
      return closureRow(eventKey)
    },
  }
}

// ─────────────────────────────── Memoria (simulación) ───────────────────────────────

export interface MemoryClosureState {
  record: ClosureRecord | null
  standings: Map<string, FinalStanding>
  results: StoredResults | null
}

export function emptyMemoryClosure(): MemoryClosureState {
  return { record: null, standings: new Map(), results: null }
}

export function memoryClosureRepository(
  state: () => MemoryClosureState,
  participants: () => ClosureParticipant[],
  eventKeyOf: () => string,
): ClosureRepository {
  const forKey = (eventKey: string) => (eventKey === eventKeyOf() ? state() : null)
  return {
    async getClosure(eventKey) {
      return forKey(eventKey)?.record ?? null
    },
    async startClosure(eventKey, eventEnd) {
      const s = state()
      if (!s.record) s.record = { eventKey, status: "capturing", eventEnd, startedAt: new Date().toISOString(), approvedAt: null, approvedBy: null }
      return s.record
    },
    async listParticipants() {
      return participants()
    },
    async listStandings(eventKey) {
      return [...(forKey(eventKey)?.standings.values() ?? [])]
    },
    async saveStanding(_eventKey, standing) {
      const s = state()
      const prev = s.standings.get(standing.participantId)
      if (prev && (prev.status === "captured" || prev.status === "manual")) return
      s.standings.set(standing.participantId, { ...standing })
    },
    async getResults(eventKey) {
      return forKey(eventKey)?.results ?? null
    },
    async saveResults(_eventKey, results) {
      const s = state()
      if (!s.results) s.results = results
      return s.results
    },
    async markApproved(_eventKey, approvedAt, approvedBy) {
      const s = state()
      if (s.record && s.record.status === "capturing") s.record = { ...s.record, status: "approved", approvedAt, approvedBy }
      return s.record
    },
  }
}
