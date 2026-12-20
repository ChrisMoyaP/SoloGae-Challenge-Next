import type {
  BaselineRecord, BaselineStatus, JobErrorCode, JobName, JobOutcome, JobRunRecord, JobRunStatus, JobSource, PoolRecord, RankCapture,
} from "@/types/Ops"

/**
 * Ciclo 7 — Persistencia operativa (tablas de scripts/sql/2027-01-c7-*.sql).
 *
 * Dos implementaciones con el mismo contrato (como el cierre del ciclo 6):
 *  - SQL (Neon): producción y rama aislada de pruebas. Toda la concurrencia se resuelve con
 *    sentencias atómicas (el driver HTTP no mantiene sesión: sin advisory locks).
 *  - Memoria: modo simulación (`pnpm dev:mock`), sin conexiones, con el reloj simulado.
 * Las garantías (lease, línea base bloqueada, pozo inmutable) las asegura cada implementación,
 * no solo quien llama.
 */

export interface OpsParticipant {
  id: string
  alias: string
  gameName: string
  tagLine: string
  puuid: string | null
  region: string | null
}

/** Datos mínimos para contar participantes confirmados (RF-C7-05). */
export interface PoolCandidate {
  competitionStatus: string | null
  twitchUsername: string | null
}

export interface AlertState {
  key: string
  state: "firing" | "resolved"
  firstDetectedAt: string
  lastSentAt: string | null
  resolvedAt: string | null
  occurrences: number
  detail: string | null
}

export interface DailySnapshotInput {
  participantId: string
  date: string
  tier: string
  rank: string
  lp: number
  rankValue: number
  /** Día de inicio del torneo: no se sobrescribe (ON CONFLICT DO NOTHING). */
  keepExisting: boolean
}

export interface SnapshotSyncRow {
  participantId: string
  atIso: string
  error: string | null
  baselineStatus: string | null
}

export interface LeaseInfo {
  runId: string
  leaseUntil: string
}

export interface CaptureStats {
  total: number
  lastSlot: string | null
  lastSlotCount: number
}

export interface OpsRepository {
  // Lease y ejecuciones (RF-C7-08, D6/D7)
  /** Adquiere el lease del trabajo si está libre o expirado (atómico). Devuelve el lease o null si está ocupado. */
  acquireLease(job: JobName, runId: string, leaseMs: number): Promise<LeaseInfo | null>
  /** Libera el lease SOLO si sigue perteneciendo a `runId`. */
  releaseLease(job: JobName, runId: string): Promise<boolean>
  getLease(job: JobName): Promise<LeaseInfo | null>
  startRun(run: { runId: string; job: JobName; source: JobSource; leaseUntil: string }): Promise<void>
  finishRun(runId: string, outcome: JobOutcome): Promise<void>
  /** Marca como interrumpidas (incomplete / lease_expired) las ejecuciones "running" con lease vencido. */
  expireStaleRuns(job: JobName): Promise<number>
  listRuns(job: JobName, limit: number): Promise<JobRunRecord[]>
  // Alertas (RF-C7-08)
  listAlerts(): Promise<AlertState[]>
  saveAlert(alert: AlertState): Promise<void>
  // Participantes
  listActiveParticipants(): Promise<OpsParticipant[]>
  savePuuid(participantId: string, puuid: string): Promise<void>
  listPoolCandidates(): Promise<PoolCandidate[]>
  // Snapshots (RF-C7-03)
  writeDailySnapshot(input: DailySnapshotInput): Promise<"saved" | "kept">
  /** Inserta la captura de la franja; false si ya existía (misma franja). */
  saveCapture(capture: RankCapture): Promise<boolean>
  captureStats(eventKey: string): Promise<CaptureStats>
  /** RF-C7-07: estado del snapshot por participante (mejor esfuerzo, nunca lanza). */
  recordSnapshotSync(rows: SnapshotSyncRow[]): Promise<boolean>
  // Línea base (RF-C7-04)
  listBaselines(eventKey: string): Promise<BaselineRecord[]>
  /** Guarda el estado; nunca modifica una fila bloqueada ni una ya capturada. */
  saveBaseline(record: BaselineRecord): Promise<boolean>
  /** Aprueba y bloquea las filas capturadas no bloqueadas. Devuelve cuántas se bloquearon. */
  approveBaselines(eventKey: string, approvedAt: string, approvedBy: string): Promise<number>
  // Pozo (RF-C7-05)
  getPool(eventKey: string): Promise<PoolRecord | null>
  /** Inserta el pozo si no existe y devuelve el almacenado (idempotente, inmutable). */
  freezePool(record: PoolRecord): Promise<PoolRecord>
}

// ─────────────────────────────── SQL (Neon) ───────────────────────────────

type SqlTag = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>
type DateLike = string | Date

const iso = (v: DateLike) => new Date(v).toISOString()
const isoOrNull = (v: DateLike | null) => (v === null || v === undefined ? null : iso(v))
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v))

interface RunRow {
  run_id: string
  job: JobName
  source: JobSource
  status: JobRunStatus
  started_at: DateLike
  finished_at: DateLike | null
  lease_until: DateLike
  error_code: JobErrorCode | null
  summary: Record<string, unknown> | null
}

const toRun = (r: RunRow): JobRunRecord => ({
  runId: r.run_id, job: r.job, source: r.source, status: r.status, startedAt: iso(r.started_at),
  finishedAt: isoOrNull(r.finished_at), leaseUntil: iso(r.lease_until), errorCode: r.error_code, summary: r.summary,
})

interface BaselineRow {
  event_key: string
  participant_id: string
  status: BaselineStatus
  captured_at: DateLike | null
  tier: string | null
  rank: string | null
  lp: number | null
  wins: number | null
  losses: number | null
  rank_value: number | null
  reason: string | null
  evidence: string | null
  attempts: number
  approved_at: DateLike | null
  approved_by: string | null
  locked: boolean
}

const toBaseline = (r: BaselineRow): BaselineRecord => ({
  eventKey: r.event_key, participantId: r.participant_id, status: r.status, capturedAt: isoOrNull(r.captured_at),
  tier: r.tier, rank: r.rank, lp: numOrNull(r.lp), wins: numOrNull(r.wins), losses: numOrNull(r.losses),
  rankValue: numOrNull(r.rank_value), reason: r.reason, evidence: r.evidence, attempts: Number(r.attempts ?? 0),
  approvedAt: isoOrNull(r.approved_at), approvedBy: r.approved_by, locked: Boolean(r.locked),
})

interface PoolRow {
  event_key: string
  participants: number
  entry_fee: number
  total: number | string
  frozen_at: DateLike
  frozen_by: string
  method: string
  notes: string | null
}

const toPool = (r: PoolRow): PoolRecord => ({
  eventKey: r.event_key, participants: Number(r.participants), entryFee: Number(r.entry_fee), total: Number(r.total),
  frozenAt: iso(r.frozen_at), frozenBy: r.frozen_by, method: r.method, notes: r.notes,
})

export function sqlOpsRepository(sql: SqlTag): OpsRepository {
  return {
    async acquireLease(job, runId, leaseMs) {
      // Único INSERT … ON CONFLICT … DO UPDATE … WHERE lease_until < now() RETURNING: solo una
      // ejecución obtiene filas; la otra recibe [] (ocupado).
      const rows = (await sql`
        INSERT INTO scheduled_job_leases (job, run_id, lease_until, acquired_at)
        VALUES (${job}, ${runId}, now() + (${leaseMs}::int * interval '1 millisecond'), now())
        ON CONFLICT (job) DO UPDATE SET
          run_id = EXCLUDED.run_id, lease_until = EXCLUDED.lease_until, acquired_at = EXCLUDED.acquired_at
        WHERE scheduled_job_leases.lease_until < now()
        RETURNING run_id, lease_until
      `) as { run_id: string; lease_until: DateLike }[] | undefined
      const r = rows?.[0]
      return r ? { runId: r.run_id ?? runId, leaseUntil: r.lease_until ? iso(r.lease_until) : new Date(Date.now() + leaseMs).toISOString() } : null
    },
    async releaseLease(job, runId) {
      const rows = (await sql`
        UPDATE scheduled_job_leases SET lease_until = now()
        WHERE job = ${job} AND run_id = ${runId} AND lease_until > now()
        RETURNING job
      `) as unknown[] | undefined
      return (rows?.length ?? 0) > 0
    },
    async getLease(job) {
      const rows = (await sql`
        SELECT run_id, lease_until FROM scheduled_job_leases WHERE job = ${job} AND lease_until > now()
      `) as { run_id: string; lease_until: DateLike }[]
      return rows[0] ? { runId: rows[0].run_id, leaseUntil: iso(rows[0].lease_until) } : null
    },
    async startRun(run) {
      await sql`
        INSERT INTO scheduled_job_runs (run_id, job, source, status, started_at, lease_until)
        VALUES (${run.runId}, ${run.job}, ${run.source}, 'running', now(), ${run.leaseUntil}::timestamptz)
        ON CONFLICT (run_id) DO NOTHING
      `
    },
    async finishRun(runId, outcome) {
      // Solo una ejecución en curso se cierra (una ya marcada como interrumpida no se reescribe).
      await sql`
        UPDATE scheduled_job_runs
        SET status = ${outcome.status}, error_code = ${outcome.errorCode},
            summary = ${JSON.stringify(outcome.summary)}::jsonb, finished_at = now()
        WHERE run_id = ${runId} AND status = 'running'
      `
    },
    async expireStaleRuns(job) {
      const rows = (await sql`
        UPDATE scheduled_job_runs
        SET status = 'incomplete', error_code = 'lease_expired', finished_at = now()
        WHERE job = ${job} AND status = 'running' AND lease_until < now()
        RETURNING run_id
      `) as unknown[] | undefined
      return rows?.length ?? 0
    },
    async listRuns(job, limit) {
      const rows = (await sql`
        SELECT run_id, job, source, status, started_at, finished_at, lease_until, error_code, summary
        FROM scheduled_job_runs WHERE job = ${job}
        ORDER BY started_at DESC LIMIT ${limit}
      `) as RunRow[]
      return rows.map(toRun)
    },
    async listAlerts() {
      const rows = (await sql`
        SELECT alert_key, state, first_detected_at, last_sent_at, resolved_at, occurrences, detail
        FROM scheduled_job_alerts
      `) as { alert_key: string; state: AlertState["state"]; first_detected_at: DateLike; last_sent_at: DateLike | null; resolved_at: DateLike | null; occurrences: number; detail: string | null }[]
      return rows.map((r) => ({
        key: r.alert_key, state: r.state, firstDetectedAt: iso(r.first_detected_at), lastSentAt: isoOrNull(r.last_sent_at),
        resolvedAt: isoOrNull(r.resolved_at), occurrences: Number(r.occurrences), detail: r.detail,
      }))
    },
    async saveAlert(a) {
      await sql`
        INSERT INTO scheduled_job_alerts (alert_key, state, first_detected_at, last_sent_at, resolved_at, occurrences, detail, updated_at)
        VALUES (${a.key}, ${a.state}, ${a.firstDetectedAt}::timestamptz, ${a.lastSentAt}::timestamptz, ${a.resolvedAt}::timestamptz, ${a.occurrences}, ${a.detail}, now())
        ON CONFLICT (alert_key) DO UPDATE SET
          state = EXCLUDED.state, first_detected_at = EXCLUDED.first_detected_at, last_sent_at = EXCLUDED.last_sent_at,
          resolved_at = EXCLUDED.resolved_at, occurrences = EXCLUDED.occurrences, detail = EXCLUDED.detail, updated_at = now()
      `
    },
    async listActiveParticipants() {
      const rows = (await sql`
        SELECT p.id, p.alias, p.game_name, p.tag_line, p.puuid, to_jsonb(p) ->> 'region' AS region
        FROM participants p WHERE p.active = true ORDER BY p.created_at ASC
      `) as { id: string; alias: string; game_name: string; tag_line: string; puuid: string | null; region: string | null }[]
      return rows.map((r) => ({ id: r.id, alias: r.alias, gameName: r.game_name, tagLine: r.tag_line, puuid: r.puuid, region: r.region }))
    },
    async savePuuid(participantId, puuid) {
      await sql`UPDATE participants SET puuid = ${puuid} WHERE id = ${participantId}`
    },
    async listPoolCandidates() {
      // Sin filtrar por `active` (visibilidad): no indica pago ni confirmación.
      const rows = (await sql`
        SELECT to_jsonb(p) ->> 'competition_status' AS competition_status, to_jsonb(p) ->> 'twitch_username' AS twitch_username FROM participants p
      `) as { competition_status: string | null; twitch_username: string | null }[]
      return rows.map((r) => ({ competitionStatus: r.competition_status, twitchUsername: r.twitch_username }))
    },
    async writeDailySnapshot(s) {
      const rows = (s.keepExisting
        ? await sql`
            INSERT INTO rank_snapshots (participant_id, tier, rank, lp, rank_value, snapshot_date)
            VALUES (${s.participantId}, ${s.tier}, ${s.rank}, ${s.lp}, ${s.rankValue}, ${s.date}::date)
            ON CONFLICT (participant_id, snapshot_date) DO NOTHING
            RETURNING id
          `
        : await sql`
            INSERT INTO rank_snapshots (participant_id, tier, rank, lp, rank_value, snapshot_date)
            VALUES (${s.participantId}, ${s.tier}, ${s.rank}, ${s.lp}, ${s.rankValue}, ${s.date}::date)
            ON CONFLICT (participant_id, snapshot_date)
            DO UPDATE SET
              tier       = EXCLUDED.tier,
              rank       = EXCLUDED.rank,
              lp         = EXCLUDED.lp,
              rank_value = EXCLUDED.rank_value
            RETURNING id
          `) as unknown[]
      return rows.length > 0 ? "saved" : "kept"
    },
    async saveCapture(c) {
      const rows = (await sql`
        INSERT INTO rank_snapshot_captures (participant_id, event_key, slot, captured_at, tier, rank, lp, rank_value, wins, losses)
        VALUES (${c.participantId}, ${c.eventKey}, ${c.slot}::timestamptz, ${c.capturedAt}::timestamptz, ${c.tier}, ${c.rank},
                ${c.lp}, ${c.rankValue}, ${c.wins}, ${c.losses})
        ON CONFLICT (participant_id, slot) DO NOTHING
        RETURNING id
      `) as unknown[]
      return rows.length > 0
    },
    async captureStats(eventKey) {
      const rows = (await sql`
        SELECT COUNT(*)::int AS total, MAX(slot) AS last_slot,
               COUNT(*) FILTER (WHERE slot = (SELECT MAX(slot) FROM rank_snapshot_captures WHERE event_key = ${eventKey}))::int AS last_count
        FROM rank_snapshot_captures WHERE event_key = ${eventKey}
      `) as { total: number; last_slot: DateLike | null; last_count: number }[]
      const r = rows[0]
      return { total: Number(r?.total ?? 0), lastSlot: r?.last_slot ? iso(r.last_slot) : null, lastSlotCount: Number(r?.last_count ?? 0) }
    },
    async recordSnapshotSync(rows) {
      if (rows.length === 0) return true
      try {
        await sql`
          UPDATE participant_sync_status s
          SET last_snapshot_at = CASE WHEN v.err IS NULL THEN v.at ELSE s.last_snapshot_at END,
              last_snapshot_error = v.err,
              baseline_status = COALESCE(v.baseline, s.baseline_status),
              updated_at = now()
          FROM unnest(
            ${rows.map((r) => r.participantId)}::uuid[],
            ${rows.map((r) => r.atIso)}::timestamptz[],
            ${rows.map((r) => r.error)}::text[],
            ${rows.map((r) => r.baselineStatus)}::text[]
          ) AS v(id, at, err, baseline)
          WHERE s.participant_id = v.id
        `
        return true
      } catch (err) {
        const code = typeof err === "object" && err !== null ? (err as { code?: string }).code : undefined
        if (code !== "42P01" && code !== "42703") console.warn("[sync-status] No se pudo registrar el estado del snapshot", err instanceof Error ? err.name : "desconocido")
        return false
      }
    },
    async listBaselines(eventKey) {
      const rows = (await sql`
        SELECT event_key, participant_id, status, captured_at, tier, rank, lp, wins, losses, rank_value, reason, evidence,
               attempts, approved_at, approved_by, locked
        FROM tournament_baselines WHERE event_key = ${eventKey}
      `) as BaselineRow[]
      return rows.map(toBaseline)
    },
    async saveBaseline(b) {
      const rows = (await sql`
        INSERT INTO tournament_baselines
          (event_key, participant_id, status, captured_at, tier, rank, lp, wins, losses, rank_value, reason, evidence, attempts, updated_at)
        VALUES
          (${b.eventKey}, ${b.participantId}, ${b.status}, ${b.capturedAt}::timestamptz, ${b.tier}, ${b.rank}, ${b.lp}, ${b.wins},
           ${b.losses}, ${b.rankValue}, ${b.reason}, ${b.evidence}, ${b.attempts}, now())
        ON CONFLICT (event_key, participant_id) DO UPDATE SET
          status = EXCLUDED.status, captured_at = EXCLUDED.captured_at, tier = EXCLUDED.tier, rank = EXCLUDED.rank,
          lp = EXCLUDED.lp, wins = EXCLUDED.wins, losses = EXCLUDED.losses, rank_value = EXCLUDED.rank_value,
          reason = EXCLUDED.reason, evidence = EXCLUDED.evidence, attempts = EXCLUDED.attempts, updated_at = now()
        WHERE tournament_baselines.locked = false AND tournament_baselines.status <> 'captured'
        RETURNING participant_id
      `) as unknown[]
      return rows.length > 0
    },
    async approveBaselines(eventKey, approvedAt, approvedBy) {
      const rows = (await sql`
        UPDATE tournament_baselines
        SET approved_at = ${approvedAt}::timestamptz, approved_by = ${approvedBy}, locked = true, updated_at = now()
        WHERE event_key = ${eventKey} AND status = 'captured' AND locked = false
        RETURNING participant_id
      `) as unknown[]
      return rows.length
    },
    async getPool(eventKey) {
      const rows = (await sql`
        SELECT event_key, participants, entry_fee, total, frozen_at, frozen_by, method, notes
        FROM tournament_pool WHERE event_key = ${eventKey}
      `) as PoolRow[]
      return rows[0] ? toPool(rows[0]) : null
    },
    async freezePool(p) {
      await sql`
        INSERT INTO tournament_pool (event_key, participants, entry_fee, total, frozen_at, frozen_by, method, notes)
        VALUES (${p.eventKey}, ${p.participants}, ${p.entryFee}, ${p.total}, ${p.frozenAt}::timestamptz, ${p.frozenBy}, ${p.method}, ${p.notes})
        ON CONFLICT (event_key) DO NOTHING
      `
      const stored = await this.getPool(p.eventKey)
      if (!stored) throw new Error("No se pudo congelar el pozo")
      return stored
    },
  }
}

// ─────────────────────────────── Memoria (simulación y pruebas) ───────────────────────────────

export interface MemoryOpsState {
  leases: Map<JobName, { runId: string; leaseUntilMs: number }>
  runs: JobRunRecord[]
  alerts: Map<string, AlertState>
  daily: Map<string, DailySnapshotInput>
  captures: Map<string, RankCapture>
  baselines: Map<string, BaselineRecord>
  pools: Map<string, PoolRecord>
  puuids: Map<string, string>
  snapshotSync: Map<string, SnapshotSyncRow>
}

export function emptyMemoryOps(): MemoryOpsState {
  return { leases: new Map(), runs: [], alerts: new Map(), daily: new Map(), captures: new Map(), baselines: new Map(), pools: new Map(), puuids: new Map(), snapshotSync: new Map() }
}

export interface MemoryOpsDeps {
  now: () => number
  participants: () => OpsParticipant[]
  poolCandidates: () => PoolCandidate[]
}

export function memoryOpsRepository(state: () => MemoryOpsState, deps: MemoryOpsDeps): OpsRepository {
  const now = () => deps.now()
  const run = (runId: string) => state().runs.find((r) => r.runId === runId)
  return {
    async acquireLease(job, runId, leaseMs) {
      const s = state()
      const current = s.leases.get(job)
      if (current && current.leaseUntilMs >= now()) return null
      const lease = { runId, leaseUntilMs: now() + leaseMs }
      s.leases.set(job, lease)
      return { runId, leaseUntil: new Date(lease.leaseUntilMs).toISOString() }
    },
    async releaseLease(job, runId) {
      const s = state()
      const current = s.leases.get(job)
      if (!current || current.runId !== runId || current.leaseUntilMs <= now()) return false
      s.leases.set(job, { runId, leaseUntilMs: now() - 1 })
      return true
    },
    async getLease(job) {
      const current = state().leases.get(job)
      return current && current.leaseUntilMs > now() ? { runId: current.runId, leaseUntil: new Date(current.leaseUntilMs).toISOString() } : null
    },
    async startRun(r) {
      if (run(r.runId)) return
      state().runs.push({ runId: r.runId, job: r.job, source: r.source, status: "running", startedAt: new Date(now()).toISOString(), finishedAt: null, leaseUntil: r.leaseUntil, errorCode: null, summary: null })
    },
    async finishRun(runId, outcome) {
      const r = run(runId)
      if (!r || r.status !== "running") return
      Object.assign(r, { status: outcome.status, errorCode: outcome.errorCode, summary: outcome.summary, finishedAt: new Date(now()).toISOString() })
    },
    async expireStaleRuns(job) {
      let n = 0
      for (const r of state().runs) {
        if (r.job === job && r.status === "running" && Date.parse(r.leaseUntil) < now()) {
          Object.assign(r, { status: "incomplete", errorCode: "lease_expired", finishedAt: new Date(now()).toISOString() })
          n++
        }
      }
      return n
    },
    async listRuns(job, limit) {
      return state().runs.filter((r) => r.job === job).sort((a, b) => b.startedAt.localeCompare(a.startedAt) || state().runs.indexOf(b) - state().runs.indexOf(a)).slice(0, limit).map((r) => ({ ...r }))
    },
    async listAlerts() {
      return [...state().alerts.values()].map((a) => ({ ...a }))
    },
    async saveAlert(a) {
      state().alerts.set(a.key, { ...a })
    },
    async listActiveParticipants() {
      const puuids = state().puuids
      return deps.participants().map((p) => ({ ...p, puuid: p.puuid ?? puuids.get(p.id) ?? null }))
    },
    async savePuuid(participantId, puuid) {
      state().puuids.set(participantId, puuid)
    },
    async listPoolCandidates() {
      return deps.poolCandidates()
    },
    async writeDailySnapshot(input) {
      const key = `${input.participantId}|${input.date}`
      const s = state()
      if (input.keepExisting && s.daily.has(key)) return "kept"
      s.daily.set(key, { ...input })
      return "saved"
    },
    async saveCapture(c) {
      const key = `${c.participantId}|${c.slot}`
      const s = state()
      if (s.captures.has(key)) return false
      s.captures.set(key, { ...c })
      return true
    },
    async captureStats(eventKey) {
      const list = [...state().captures.values()].filter((c) => c.eventKey === eventKey)
      const lastSlot = list.reduce<string | null>((max, c) => (max === null || c.slot > max ? c.slot : max), null)
      return { total: list.length, lastSlot, lastSlotCount: list.filter((c) => c.slot === lastSlot).length }
    },
    async recordSnapshotSync(rows) {
      for (const r of rows) state().snapshotSync.set(r.participantId, { ...r })
      return true
    },
    async listBaselines(eventKey) {
      return [...state().baselines.values()].filter((b) => b.eventKey === eventKey).map((b) => ({ ...b }))
    },
    async saveBaseline(b) {
      const key = `${b.eventKey}|${b.participantId}`
      const s = state()
      const prev = s.baselines.get(key)
      if (prev && (prev.locked || prev.status === "captured")) return false
      s.baselines.set(key, { ...b, approvedAt: prev?.approvedAt ?? null, approvedBy: prev?.approvedBy ?? null, locked: prev?.locked ?? false })
      return true
    },
    async approveBaselines(eventKey, approvedAt, approvedBy) {
      let n = 0
      for (const b of state().baselines.values()) {
        if (b.eventKey === eventKey && b.status === "captured" && !b.locked) {
          Object.assign(b, { approvedAt, approvedBy, locked: true })
          n++
        }
      }
      return n
    },
    async getPool(eventKey) {
      const p = state().pools.get(eventKey)
      return p ? { ...p } : null
    },
    async freezePool(p) {
      const s = state()
      if (!s.pools.has(p.eventKey)) s.pools.set(p.eventKey, { ...p })
      return { ...s.pools.get(p.eventKey)! }
    },
  }
}
