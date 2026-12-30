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
  /** Ventana [ACTIVE_FROM, ACTIVE_UNTIL) en ISO 8601: fuera de ella no se llama a Vercel. Sin definir, sin límite. */
  ACTIVE_FROM?: string
  ACTIVE_UNTIL?: string
  /**
   * Ciclo 9 — Secreto "Protection Bypass for Automation" de Vercel (`wrangler secret put VERCEL_BYPASS_SECRET`).
   * Solo atraviesa la protección de despliegue de Vercel (cabecera x-vercel-protection-bypass): las rutas
   * /api/jobs/* siguen exigiendo su propio Bearer SCHEDULER_SECRET. Opcional (sin protección, no se envía).
   */
  VERCEL_BYPASS_SECRET?: string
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
  if ([env.ACTIVE_FROM, env.ACTIVE_UNTIL].some((d) => d && Number.isNaN(Date.parse(d)))) return "ACTIVE_FROM / ACTIVE_UNTIL inválida"
  return null
}

export function isWithinActiveWindow(ms: number, env: Env): boolean {
  if (env.ACTIVE_FROM && ms < Date.parse(env.ACTIVE_FROM)) return false
  return !(env.ACTIVE_UNTIL && ms >= Date.parse(env.ACTIVE_UNTIL))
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
      headers: {
        Authorization: `Bearer ${env.SCHEDULER_SECRET}`, "X-SoloGae-Source": "scheduler", "Content-Type": "application/json",
        ...(env.VERCEL_BYPASS_SECRET ? { "x-vercel-protection-bypass": env.VERCEL_BYPASS_SECRET } : {}),
      },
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
    const reason = res.status === 401 && !body
      ? "bloqueado por la protección de Vercel (revisa VERCEL_BYPASS_SECRET)"
      : res.status === 401 ? "no autorizado (revisa SCHEDULER_SECRET en Vercel y Cloudflare)" : code
    return { task, outcome: "error", status: res.status, durationMs, reason }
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

/** Minutos entre disparos del cron adaptativo ("*\/N * * * *"); por defecto 2. */
function tickMinutes(env: Env): number {
  const m = /^\*\/(\d{1,2})\s/.exec(norm(env.ADAPTIVE_CRON ?? "") + " ")
  const n = m ? Number(m[1]) : 2
  return n >= 1 && n <= 30 ? n : 2
}

/**
 * Tareas del disparo adaptativo (en orden: el snapshot primero, luego la ingesta).
 * Un período se ejecuta en el PRIMER disparo que cae dentro de él (`minute % período < tick`): con disparos
 * cada 2 min, `minute % 15 === 0` solo ocurriría a los :00 y :30 (la ingesta de reposo sería cada 30 min).
 * El snapshot no depende de la ventana rápida: cada 30 min todo el día.
 */
export function adaptiveTasks(scheduledTime: number, env: Env): Task[] {
  const { hour, minute } = localTime(scheduledTime, env.TIME_ZONE || DEFAULT_TIME_ZONE)
  const [from, to] = parseWindow(env.FAST_WINDOW)
  const fast = from <= to ? hour >= from && hour < to : hour >= from || hour < to
  const idleN = Number(env.IDLE_EVERY_MIN)
  const idle = Number.isInteger(idleN) && idleN >= 2 && idleN <= 60 ? idleN : DEFAULT_IDLE_EVERY_MIN
  const tick = tickMinutes(env)
  const tasks: Task[] = []
  if (minute % 30 < tick) tasks.push("snapshot")
  if (fast || minute % idle < tick) tasks.push("ingest")
  return tasks
}

export async function handleScheduled(event: ScheduledEventLike, env: Env, fetchImpl: typeof fetch = fetch): Promise<RunResult | RunResult[]> {
  if (!isWithinActiveWindow(event.scheduledTime, env)) return []
  // En modo adaptativo todos los crons son el mismo pulso, repartido por fechas ([triggers] en wrangler.toml).
  if (env.ADAPTIVE_CRON) {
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
