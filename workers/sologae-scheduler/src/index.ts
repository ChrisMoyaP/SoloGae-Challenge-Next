/**
 * RF-C7-01 — sologae-scheduler (Cloudflare Worker, plan gratuito).
 *
 * Único propósito: en cada Cron Trigger, llamar al endpoint protegido de SoloGae en Vercel:
 *   POST {TARGET_BASE_URL}/api/jobs/ingest     (por defecto cada 15 min)
 *   POST {TARGET_BASE_URL}/api/jobs/snapshot   (por defecto cada 30 min)
 * con `Authorization: Bearer ${SCHEDULER_SECRET}` (secreto de Wrangler, nunca en el código).
 *
 * - No accede a Neon ni a Riot: toda la lógica, el lease y los límites están en Vercel.
 * - La tarea se decide por `event.cron` comparándolo con INGEST_CRON / SNAPSHOT_CRON (vars).
 * - Timeout con AbortController (REQUEST_TIMEOUT_MS, por defecto 290 s: Vercel corta a los 300 s).
 * - 409 (lease ocupado) es un resultado esperado: se registra como omitido, no como error.
 * - Logs sin secretos ni cuerpos completos (solo estado, código y duración).
 * - `fetch()` público → 404: el Worker no expone nada por HTTP.
 */

export interface Env {
  /** URL base del sitio (p. ej. https://<proyecto>.vercel.app). Variable (no secreta). */
  TARGET_BASE_URL?: string
  /** Secreto compartido con Vercel (SCHEDULER_SECRET). `wrangler secret put SCHEDULER_SECRET`. */
  SCHEDULER_SECRET?: string
  /** Expresiones cron que identifican cada tarea (deben coincidir con [triggers] crons). */
  INGEST_CRON?: string
  SNAPSHOT_CRON?: string
  /** Timeout de la llamada a Vercel (ms). */
  REQUEST_TIMEOUT_MS?: string
  /**
   * Ciclo 9 — Modo adaptativo (opcional). Un único cron (p. ej. "*\/2 * * * *") decide en cada minuto:
   * snapshot a los :00 y :30; ingesta en cada disparo dentro de FAST_WINDOW (horas de Chile, "16-02"
   * cruza la medianoche) y, fuera de ella, solo cada IDLE_EVERY_MIN minutos. Sin ADAPTIVE_CRON se usa
   * el modo anterior (INGEST_CRON / SNAPSHOT_CRON).
   */
  ADAPTIVE_CRON?: string
  FAST_WINDOW?: string
  IDLE_EVERY_MIN?: string
  TIME_ZONE?: string
}

/** Subconjunto de los tipos de Workers que se usa (evita depender de @cloudflare/workers-types). */
export interface ScheduledEventLike {
  cron: string
  scheduledTime: number
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void
}

export type Task = "ingest" | "snapshot"

export const DEFAULT_INGEST_CRON = "*/15 * * * *"
export const DEFAULT_SNAPSHOT_CRON = "*/30 * * * *"
export const DEFAULT_TIMEOUT_MS = 290_000
const MIN_SECRET_LENGTH = 32

export type RunResult =
  | { task: Task; outcome: "ok" | "incomplete" | "busy" | "skipped"; status: number; durationMs: number }
  | { task: Task | null; outcome: "error"; status: number | null; durationMs: number; reason: string }

const norm = (cron: string) => cron.trim().replace(/\s+/g, " ")

export function taskForCron(cron: string, env: Env): Task | null {
  const c = norm(cron)
  if (c === norm(env.INGEST_CRON || DEFAULT_INGEST_CRON)) return "ingest"
  if (c === norm(env.SNAPSHOT_CRON || DEFAULT_SNAPSHOT_CRON)) return "snapshot"
  return null
}

/** Valida la configuración. Devuelve el motivo (sin valores) o null si es válida. */
export function configError(env: Env): string | null {
  if (!env.SCHEDULER_SECRET || env.SCHEDULER_SECRET.length < MIN_SECRET_LENGTH) return "SCHEDULER_SECRET ausente o demasiado corto"
  let url: URL
  try {
    url = new URL(env.TARGET_BASE_URL ?? "")
  } catch {
    return "TARGET_BASE_URL inválida"
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1"
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return "TARGET_BASE_URL debe usar https"
  return null
}

function timeoutMs(env: Env): number {
  const n = Number(env.REQUEST_TIMEOUT_MS)
  return Number.isInteger(n) && n >= 1000 && n <= 900_000 ? n : DEFAULT_TIMEOUT_MS
}

/** Llama al endpoint de la tarea. Nunca lanza: devuelve el resultado clasificado. */
export async function runTask(task: Task, env: Env, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): Promise<RunResult> {
  const started = now()
  const invalid = configError(env)
  if (invalid) return { task, outcome: "error", status: null, durationMs: 0, reason: invalid }
  const base = (env.TARGET_BASE_URL ?? "").replace(/\/+$/, "")
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs(env))
  try {
    const res = await fetchImpl(`${base}/api/jobs/${task}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.SCHEDULER_SECRET}`, "X-SoloGae-Source": "scheduler", "Content-Type": "application/json" },
      body: "{}",
      signal: controller.signal,
    })
    const durationMs = now() - started
    const body = (await res.json().catch(() => null)) as { status?: unknown; errorCode?: unknown } | null
    const status = typeof body?.status === "string" ? body.status : null
    if (res.status === 409) return { task, outcome: "busy", status: 409, durationMs }
    if (res.ok) {
      const outcome = status === "skipped" ? "skipped" : status === "incomplete" ? "incomplete" : "ok"
      return { task, outcome, status: res.status, durationMs }
    }
    const code = typeof body?.errorCode === "string" ? body.errorCode : `http_${res.status}`
    return { task, outcome: "error", status: res.status, durationMs, reason: res.status === 401 ? "no autorizado (revisa SCHEDULER_SECRET en Vercel y Cloudflare)" : code }
  } catch (err) {
    const aborted = controller.signal.aborted
    return { task, outcome: "error", status: null, durationMs: now() - started, reason: aborted ? "timeout" : err instanceof Error ? err.name : "error de red" }
  } finally {
    clearTimeout(timer)
  }
}

export function logResult(r: RunResult, cron: string): void {
  const line = JSON.stringify({ worker: "sologae-scheduler", cron, ...r })
  if (r.outcome === "error") console.error(line)
  else console.log(line)
}

export const DEFAULT_FAST_WINDOW = "16-02"
export const DEFAULT_IDLE_EVERY_MIN = 15
export const DEFAULT_TIME_ZONE = "America/Santiago"

/** "16-02" → [16, 2]; inválida → la ventana por defecto. */
export function parseWindow(raw: string | undefined): [number, number] {
  const m = /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(raw ?? "")
  const a = m ? Number(m[1]) : NaN
  const b = m ? Number(m[2]) : NaN
  if (!(a >= 0 && a <= 23 && b >= 0 && b <= 24)) return parseWindow(DEFAULT_FAST_WINDOW)
  return [a, b]
}

function localTime(ms: number, timeZone: string): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date(ms))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
  return { hour: get("hour") % 24, minute: get("minute") }
}

/** Tareas del disparo adaptativo (en orden: el snapshot primero, luego la ingesta). */
export function adaptiveTasks(scheduledTime: number, env: Env): Task[] {
  const { hour, minute } = localTime(scheduledTime, env.TIME_ZONE || DEFAULT_TIME_ZONE)
  const [from, to] = parseWindow(env.FAST_WINDOW)
  const fast = from <= to ? hour >= from && hour < to : hour >= from || hour < to
  const idleN = Number(env.IDLE_EVERY_MIN)
  const idle = Number.isInteger(idleN) && idleN >= 2 && idleN <= 60 ? idleN : DEFAULT_IDLE_EVERY_MIN
  const tasks: Task[] = []
  if (minute % 30 === 0) tasks.push("snapshot")
  if (fast || minute % idle === 0) tasks.push("ingest")
  return tasks
}

export async function handleScheduled(event: ScheduledEventLike, env: Env, fetchImpl: typeof fetch = fetch): Promise<RunResult | RunResult[]> {
  if (env.ADAPTIVE_CRON && norm(event.cron) === norm(env.ADAPTIVE_CRON)) {
    const results: RunResult[] = []
    // Secuencial: nunca compiten por el presupuesto de Riot ni por Neon.
    for (const task of adaptiveTasks(event.scheduledTime, env)) {
      const r = await runTask(task, env, fetchImpl)
      logResult(r, event.cron)
      results.push(r)
    }
    return results
  }
  const task = taskForCron(event.cron, env)
  if (!task) {
    const r: RunResult = { task: null, outcome: "error", status: null, durationMs: 0, reason: "cron sin tarea asociada" }
    logResult(r, event.cron)
    return r
  }
  const r = await runTask(task, env, fetchImpl)
  logResult(r, event.cron)
  return r
}

export default {
  async fetch(): Promise<Response> {
    return new Response("Not found", { status: 404 })
  },
  async scheduled(event: ScheduledEventLike, env: Env, ctx: ExecutionContextLike): Promise<void> {
    ctx.waitUntil(handleScheduled(event, env))
  },
}
