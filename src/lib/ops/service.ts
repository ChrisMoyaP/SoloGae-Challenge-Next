import { randomUUID } from "node:crypto"
import sql from "@/lib/db"
import { isDemoMode, isMockDataEnabled, isMockServerEnabled } from "@/mock/guard"
import { mockOpsRepository } from "@/mock/server/opsStore"
import type { JobErrorCode, JobName, JobOutcome, JobSource } from "@/types/Ops"
import { deliverAlerts, planAlerts, type AlertDelivery } from "./alerts"
import { sqlOpsRepository, type LeaseInfo, type OpsRepository } from "./repository"

/**
 * Ciclo 7 — Selección del repositorio operativo y ejecutor de trabajos con lease (D6/D7).
 */
let override: OpsRepository | null | undefined
/** Solo pruebas. `undefined` vuelve a la selección normal. */
export function setOpsRepositoryForTests(repo: OpsRepository | null | undefined) {
  override = repo
}

/**
 * Neon (producción o rama aislada), memoria (simulación) o memoria de solo lectura (DEMO: las
 * rutas de escritura están bloqueadas por middleware y por `isOpsWritable`).
 */
export function getOpsRepository(): OpsRepository {
  if (override !== undefined && override !== null) return override
  if (isMockDataEnabled()) return mockOpsRepository()
  return sqlOpsRepository(sql as unknown as Parameters<typeof sqlOpsRepository>[0])
}

/** false en DEMO (solo lectura) o si una prueba lo deshabilita con `setOpsRepositoryForTests(null)`. */
export function isOpsWritable(): boolean {
  if (override === null) return false
  return !isDemoMode()
}

/** true si el error de Postgres indica tabla inexistente (migración del ciclo 7 sin aplicar). */
export function isMissingTable(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "42P01"
}

/** Clasificación conservadora de un error inesperado (sin mensajes). */
export function classifyError(err: unknown): JobErrorCode {
  const code = typeof err === "object" && err !== null ? (err as { code?: unknown }).code : undefined
  if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return "db_error"
  if (err instanceof Error && /neon|database|postgres/i.test(err.name + err.message)) return "db_error"
  return "unexpected"
}

/** Duración del lease: mayor que maxDuration (300 s) para que una ejecución viva no lo pierda. */
export const JOB_LEASE_MS = 360_000

export type RunJobResult<T> =
  | { kind: "busy"; lease: LeaseInfo | null }
  | { kind: "done"; runId: string; lease: "acquired" | "unavailable"; outcome: JobOutcome; payload: T | null; alerts: AlertDelivery }

export class JobInfrastructureError extends Error {
  constructor() {
    super("No se pudo adquirir el lease del trabajo")
    this.name = "JobInfrastructureError"
  }
}

export interface RunJobOptions<T> {
  job: JobName
  source: JobSource
  repo?: OpsRepository
  leaseMs?: number
  now?: () => number
  /** Trabajo real. Si lanza, la ejecución queda "failed" (db_error/unexpected). */
  work: (ctx: { runId: string }) => Promise<{ outcome: JobOutcome; payload: T }>
  env?: Record<string, string | undefined>
  fetchImpl?: typeof fetch
}

/**
 * Ejecuta un trabajo con lease atómico compartido por todas sus rutas (nuevas y antiguas):
 *  1. Adquiere el lease (INSERT … ON CONFLICT … WHERE lease_until < now()). Ocupado → "busy".
 *     Sin las tablas del ciclo 7 (42P01) se ejecuta sin lease, como antes del ciclo (transición).
 *  2. Marca como interrumpidas las ejecuciones previas con lease vencido y registra la nueva.
 *  3. Ejecuta, registra el resultado y libera el lease SOLO si sigue siendo suyo (run_id).
 *  4. Evalúa alertas (mejor esfuerzo; nunca cambia el resultado).
 */
export async function runScheduledJob<T>(opts: RunJobOptions<T>): Promise<RunJobResult<T>> {
  const repo = opts.repo ?? getOpsRepository()
  const runId = randomUUID()
  const now = opts.now ?? Date.now
  let lease: "acquired" | "unavailable" = "acquired"
  try {
    const acquired = await repo.acquireLease(opts.job, runId, opts.leaseMs ?? JOB_LEASE_MS)
    if (!acquired) {
      const current = await repo.getLease(opts.job).catch(() => null)
      console.warn(`[jobs] ${opts.job}: otra ejecución tiene el lease; se omite (${opts.source}).`)
      return { kind: "busy", lease: current }
    }
    await repo.expireStaleRuns(opts.job).catch(() => 0)
    await repo.startRun({ runId, job: opts.job, source: opts.source, leaseUntil: acquired.leaseUntil }).catch((err) => {
      console.warn(`[jobs] ${opts.job}: no se pudo registrar el inicio`, err instanceof Error ? err.name : "desconocido")
    })
  } catch (err) {
    if (!isMissingTable(err)) {
      console.error(`[jobs] ${opts.job}: error al adquirir el lease`, err instanceof Error ? err.name : "desconocido")
      throw new JobInfrastructureError()
    }
    console.warn(`[jobs] ${opts.job}: tablas del ciclo 7 sin migrar; se ejecuta sin lease (transición).`)
    lease = "unavailable"
  }

  let outcome: JobOutcome
  let payload: T | null = null
  try {
    const result = await opts.work({ runId })
    outcome = result.outcome
    payload = result.payload
  } catch (err) {
    const errorCode = classifyError(err)
    console.error(`[jobs] ${opts.job}: error inesperado`, err instanceof Error ? err.name : "desconocido")
    outcome = { status: "failed", errorCode, summary: { error: errorCode === "db_error" ? "Error de base de datos" : "Error inesperado" } }
  }

  let alerts: AlertDelivery = "none"
  if (lease === "acquired") {
    await repo.finishRun(runId, outcome).catch((err) => console.warn(`[jobs] ${opts.job}: no se pudo registrar el resultado`, err instanceof Error ? err.name : "desconocido"))
    await repo.releaseLease(opts.job, runId).catch((err) => console.warn(`[jobs] ${opts.job}: no se pudo liberar el lease (expira solo)`, err instanceof Error ? err.name : "desconocido"))
    alerts = await evaluateAlerts(repo, opts.job, now(), opts.env, opts.fetchImpl)
  }
  return { kind: "done", runId, lease, outcome, payload, alerts }
}

/** Evalúa y entrega alertas del trabajo. Mejor esfuerzo: nunca lanza. */
export async function evaluateAlerts(
  repo: OpsRepository,
  job: JobName,
  nowMs: number,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<AlertDelivery> {
  try {
    const [runs, states] = await Promise.all([repo.listRuns(job, 10), repo.listAlerts()])
    const plan = planAlerts(job, runs, states, nowMs)
    // En simulación nunca se envían correos reales: solo registro.
    const delivery = await deliverAlerts(plan, new Date(nowMs), isMockServerEnabled() ? {} : env, fetchImpl)
    for (const u of plan.updates) await repo.saveAlert(u)
    return delivery
  } catch (err) {
    console.warn(`[alertas] No se pudieron evaluar las alertas de ${job}`, err instanceof Error ? err.name : "desconocido")
    return "none"
  }
}
