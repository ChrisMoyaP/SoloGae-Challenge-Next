import type { EventConfig } from "@/constants/events"
import { createJobRiotClient, readRiotClientConfig, type RiotClient } from "@/lib/ingest/riotClient"
import { createRiotBudgetReserver } from "@/lib/ingest/riotBudget"
import { runIngestion } from "@/lib/ingest/runIngestion"
import type { IngestReport } from "@/types/Ingest"
import type { JobName, JobSource } from "@/types/Ops"
import { ingestOutcome } from "./ingestJob"
import type { OpsRepository } from "./repository"
import { getOpsRepository, runScheduledJob, type RunJobResult } from "./service"
import { runSnapshotJob, snapshotOutcome, type SnapshotJobReport } from "./snapshotJob"

/**
 * Ciclo 7 — Ejecución de los trabajos con lease (compartida por /api/jobs/*, las rutas antiguas
 * /api/ingest-matches y /api/snapshot, y el panel de simulación).
 */
export interface ExecuteOptions {
  cfg: EventConfig
  source: JobSource
  /** Presupuesto de tiempo (ms epoch) para las consultas a Riot. */
  deadlineMs: number
  repo?: OpsRepository
  /** Cliente de Riot (por omisión, el de trabajos configurado por entorno). */
  riot?: RiotClient
  now?: () => number
}

/**
 * Ciclo 9 — Cliente de los trabajos con el presupuesto de Riot compartido entre procesos e instancias:
 * cada solicitud se reserva de forma atómica en Neon antes de enviarse (src/lib/ingest/riotBudget.ts).
 */
/** Ciclo 9: error registrado en la ejecución (scheduled_job_runs) cuando falta el presupuesto compartido. */
export const BUDGET_UNAVAILABLE = "Presupuesto compartido de Riot no disponible (riot_request_budget): consultas detenidas y trabajo pospuesto"

export function createSharedBudgetRiotClient(deadlineMs: number): RiotClient {
  return createJobRiotClient(deadlineMs, { reserve: createRiotBudgetReserver(readRiotClientConfig().rateLimits) })
}

export function executeIngestJob(opts: ExecuteOptions): Promise<RunJobResult<IngestReport>> {
  const now = opts.now ?? Date.now
  const repo = opts.repo ?? getOpsRepository()
  return runScheduledJob({
    job: "ingest",
    source: opts.source,
    repo,
    now,
    work: async () => {
      const riot = opts.riot ?? createSharedBudgetRiotClient(opts.deadlineMs)
      const report = await runIngestion({ cfg: opts.cfg, nowMs: now(), riot, clock: now, live: true })
      if (riot.stats?.().budgetUnavailable) report.errors.push(BUDGET_UNAVAILABLE)
      return { outcome: ingestOutcome(report), payload: report }
    },
  })
}

export function executeSnapshotJob(opts: ExecuteOptions): Promise<RunJobResult<SnapshotJobReport>> {
  const now = opts.now ?? Date.now
  const repo = opts.repo ?? getOpsRepository()
  return runScheduledJob({
    job: "snapshot",
    source: opts.source,
    repo,
    now,
    work: async () => {
      const riot = opts.riot ?? createSharedBudgetRiotClient(opts.deadlineMs)
      const report = await runSnapshotJob({ cfg: opts.cfg, nowMs: now(), riot, repo, clock: now })
      if (riot.stats?.().budgetUnavailable) report.errors.push(BUDGET_UNAVAILABLE)
      return { outcome: snapshotOutcome(report), payload: report }
    },
  })
}

/**
 * Respuesta HTTP de un trabajo: 200 (éxito o incompleto: continúa en la siguiente ejecución),
 * 409 (otra ejecución tiene el lease) o 500 (falló; solo código, sin detalles internos).
 */
export function jobResponseBody<T>(job: JobName, result: RunJobResult<T>): { status: number; body: Record<string, unknown> } {
  if (result.kind === "busy") {
    return { status: 409, body: { job, status: "busy", message: "Otra ejecución del mismo trabajo está en curso: se omite.", leaseUntil: result.lease?.leaseUntil ?? null } }
  }
  const { outcome } = result
  return {
    status: outcome.status === "failed" ? 500 : 200,
    body: { job, runId: result.runId, lease: result.lease, status: outcome.status, errorCode: outcome.errorCode, alerts: result.alerts, report: result.payload },
  }
}

const SOURCES: readonly JobSource[] = ["scheduler", "manual"]

/** Origen declarado por el cliente (cabecera X-SoloGae-Source); solo valores conocidos. */
export function parseJobSource(header: string | null, fallback: JobSource = "manual"): JobSource {
  const v = header?.trim().toLowerCase()
  return (SOURCES as readonly string[]).includes(v ?? "") ? (v as JobSource) : fallback
}
