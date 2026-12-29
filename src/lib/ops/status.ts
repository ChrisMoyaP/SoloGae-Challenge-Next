import { getEventPhase, type EventConfig } from "@/constants/events"
import { drawEventKey } from "@/lib/challenges"
import { JOB_NAMES, type JobName, type JobRunRecord, type PublicPool } from "@/types/Ops"
import { summarizeBaselines, type BaselineSummary } from "./baseline"
import { countConfirmed, toPublicPool } from "./pool"
import type { AlertState, CaptureStats, LeaseInfo, OpsRepository } from "./repository"
import { isMissingTable } from "./service"
import { SLOT_MS, slotStartMs } from "./slots"

/**
 * RF-C7-08 — Estado operativo para GET /api/jobs/status y el panel de simulación.
 * Sin datos sensibles: sin PUUID, sin secretos, sin cuerpos de Riot, sin evidencias ni motivos de
 * sanciones. Solo conteos, estados, horas y códigos de error.
 */
export interface JobStatus {
  job: JobName
  lease: { held: boolean; until: string | null }
  lastRun: Pick<JobRunRecord, "status" | "startedAt" | "finishedAt" | "errorCode" | "source"> | null
  lastSuccessAt: string | null
  consecutiveFailures: number
  recent: Pick<JobRunRecord, "status" | "startedAt" | "finishedAt" | "errorCode" | "source">[]
}

export interface OpsStatus {
  generatedAt: string
  phase: "before" | "active" | "finished"
  /** false si las tablas del ciclo 7 aún no se migraron. */
  migrated: boolean
  jobs: JobStatus[]
  captures: (CaptureStats & { expectedSlotsSoFar: number; lastSlotStale: boolean }) | null
  baseline: Omit<BaselineSummary, "participants"> | null
  pool: PublicPool | null
  alerts: Pick<AlertState, "key" | "state" | "firstDetectedAt" | "lastSentAt" | "occurrences">[]
}

const brief = (r: JobRunRecord) => ({ status: r.status, startedAt: r.startedAt, finishedAt: r.finishedAt, errorCode: r.errorCode, source: r.source })

function jobStatus(job: JobName, runs: JobRunRecord[], lease: LeaseInfo | null): JobStatus {
  const finished = runs.filter((r) => r.status !== "running")
  let consecutiveFailures = 0
  for (const r of finished) {
    if (r.status === "success") break
    consecutiveFailures++
  }
  return {
    job,
    lease: { held: Boolean(lease), until: lease?.leaseUntil ?? null },
    lastRun: runs[0] ? brief(runs[0]) : null,
    lastSuccessAt: finished.find((r) => r.status === "success")?.finishedAt ?? null,
    consecutiveFailures,
    recent: runs.slice(0, 10).map(brief),
  }
}

async function soft<T>(fn: () => Promise<T>, onMissing: () => void): Promise<T | null> {
  try {
    return await fn()
  } catch (err) {
    if (isMissingTable(err)) {
      onMissing()
      return null
    }
    throw err
  }
}

export async function buildOpsStatus(repo: OpsRepository, cfg: EventConfig, nowMs: number): Promise<OpsStatus> {
  const eventKey = drawEventKey(cfg)
  let migrated = true
  const missing = () => { migrated = false }
  const jobs: JobStatus[] = []
  for (const job of JOB_NAMES) {
    const runs = (await soft(() => repo.listRuns(job, 20), missing)) ?? []
    const lease = await soft(() => repo.getLease(job), missing)
    jobs.push(jobStatus(job, runs, lease))
  }
  const phase = getEventPhase(nowMs, cfg)
  const stats = await soft(() => repo.captureStats(eventKey), missing)
  const startMs = cfg.start.getTime()
  const lastExpected = Math.min(nowMs, cfg.end.getTime() - 1)
  const expectedSlotsSoFar = phase === "before" ? 0 : Math.floor((slotStartMs(lastExpected) - slotStartMs(startMs)) / SLOT_MS) + 1
  const captures = stats
    ? { ...stats, expectedSlotsSoFar, lastSlotStale: phase === "active" && (!stats.lastSlot || nowMs - Date.parse(stats.lastSlot) > 2 * SLOT_MS) }
    : null
  const participants = await repo.listActiveParticipants()
  const baselines = await soft(() => repo.listBaselines(eventKey), missing)
  let baseline: OpsStatus["baseline"] = null
  if (baselines) {
    const { participants: _rows, ...rest } = summarizeBaselines(eventKey, participants, baselines)
    void _rows
    baseline = rest
  }
  const frozen = await soft(() => repo.getPool(eventKey), missing)
  const pool = toPublicPool(frozen, countConfirmed(await repo.listPoolCandidates()))
  const alerts = ((await soft(() => repo.listAlerts(), missing)) ?? []).map((a) => ({ key: a.key, state: a.state, firstDetectedAt: a.firstDetectedAt, lastSentAt: a.lastSentAt, occurrences: a.occurrences }))
  return { generatedAt: new Date(nowMs).toISOString(), phase, migrated, jobs, captures, baseline, pool, alerts }
}
