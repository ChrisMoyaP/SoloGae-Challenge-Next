import type { EventConfig } from "@/constants/events"
import { createJobRiotClient, type RiotClient } from "@/lib/ingest/riotClient"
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

export function executeIngestJob(opts: ExecuteOptions): Promise<RunJobResult<IngestReport>> {
  const now = opts.now ?? Date.now
  return runScheduledJob({
    job: "ingest",
    source: opts.source,
    repo: opts.repo ?? getOpsRepository(),
    now,
    work: async () => {
      const riot = opts.riot ?? createJobRiotClient(opts.deadlineMs)
      const report = await runIngestion({ cfg: opts.cfg, nowMs: now(), riot, clock: now })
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
      const riot = opts.riot ?? createJobRiotClient(opts.deadlineMs)
      const report = await runSnapshotJob({ cfg: opts.cfg, nowMs: now(), riot, repo, clock: now })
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
