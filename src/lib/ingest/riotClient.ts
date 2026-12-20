/**
 * Cliente de Riot para los procesos del servidor (ingesta, snapshots, línea base y cierre).
 *
 * Comportamiento base (sin opciones nuevas, igual que antes del ciclo 7):
 *  - espacia las llamadas (dev key ~100 req / 2 min → 1 llamada cada 1,3 s);
 *  - reintenta 429 respetando Retry-After con un límite de reintentos;
 *  - corta antes de superar el presupuesto de tiempo (deadline) de la ejecución.
 *
 * RF-C7-06 (opt-in; lo usan los trabajos programados con `createJobRiotClient`):
 *  - ventanas de límite configurables (formato de Riot "20:1,100:120" = 20 req/1 s y 100 req/2 min);
 *  - 5xx y timeouts: reintentos limitados con backoff exponencial;
 *  - 401/403: error clasificado `RiotAuthError` ("clave inválida o expirada"), sin reintentos, que
 *    aborta la ejecución;
 *  - tope opcional de solicitudes por ejecución (`maxRequests`): al agotarlo se comporta como un
 *    deadline (lo pendiente continúa en la siguiente ejecución).
 * La clave se lee de RIOT_API_KEY y nunca se registra.
 */

export const DEFAULT_MIN_INTERVAL_MS = 1300
export const DEFAULT_MAX_RETRIES = 3
const DEFAULT_RETRY_AFTER_SEC = 5
/** Margen reservado para que la propia request termine antes del deadline. */
export const REQUEST_RESERVE_MS = 5000
/** Ciclo 9: espera entre intentos de reserva cuando el presupuesto compartido está agotado. */
export const BUDGET_RETRY_MS = 1000

export class DeadlineReachedError extends Error {
  constructor(message = "Presupuesto de tiempo agotado") {
    super(message)
    this.name = "DeadlineReachedError"
  }
}

/**
 * Ciclo 9 — Presupuesto compartido de Riot (riot_request_budget) no disponible en un entorno real.
 * Extiende DeadlineReachedError para que cada trabajo lo trate igual: deja de consultar Riot y
 * pospone lo pendiente (estado `incomplete`) sin perderlo.
 */
export class RiotBudgetUnavailableError extends DeadlineReachedError {
  constructor() {
    super("Presupuesto compartido de Riot no disponible: consultas detenidas")
    this.name = "RiotBudgetUnavailableError"
  }
}

/** RF-C7-06 — Riot rechazó la clave (401/403): inválida o expirada. No se reintenta. */
export class RiotAuthError extends Error {
  readonly code = "riot_key_invalid" as const
  constructor(public readonly status: number) {
    super("Clave de Riot inválida o expirada")
    this.name = "RiotAuthError"
  }
}

export interface RiotClientState {
  lastRequestAt: number
  /** Instantes de las últimas solicitudes (ventanas de límite). */
  history?: number[]
  /** Ciclo 9: ritmo y ventanas por host de Riot (los límites de Riot son por región/ruteo). */
  hosts?: Record<string, { lastRequestAt: number; history: number[] }>
}

// Compartido entre ejecuciones de la misma instancia para no duplicar el ritmo si se solapan.
const sharedState: RiotClientState = { lastRequestAt: 0, history: [] }

export interface RateWindow {
  max: number
  windowMs: number
}

export interface RiotClientOptions {
  deadlineMs: number
  minIntervalMs?: number
  maxRetries?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  fetchImpl?: typeof fetch
  state?: RiotClientState
  /** RF-C7-06: ventanas de límite (además del intervalo mínimo). */
  rateLimits?: RateWindow[]
  /** RF-C7-06: reintentos ante 5xx o timeout (0 = sin reintentos, comportamiento anterior). */
  serverRetries?: number
  /** RF-C7-06: espera base del backoff exponencial (ms). */
  backoffBaseMs?: number
  /** RF-C7-06: timeout por solicitud (ms); sin valor no hay timeout propio. */
  timeoutMs?: number
  /** RF-C7-06: 401/403 lanzan RiotAuthError en vez de devolver la respuesta. */
  abortOnAuthError?: boolean
  /** RF-C7-06: tope de solicitudes de esta ejecución (null = sin tope). */
  maxRequests?: number | null
  /** Ciclo 9: ritmo y ventanas independientes por host (región); sin valor, globales como antes. */
  perHost?: boolean
  /**
   * Ciclo 9: reserva atómica del presupuesto compartido (Neon) antes de cada solicitud. "denied" →
   * espera y reintenta hasta el deadline (luego se pospone); "unavailable" → solo el límite local.
   */
  reserve?: (host: string) => Promise<"granted" | "denied" | "unavailable" | "blocked">
}

export interface RiotClientStats {
  requests: number
  /** Ciclo 9: solicitudes por host (presupuesto compartido entre ejecuciones e instancias). */
  byHost?: Record<string, number>
  /** Ciclo 9: esperas porque el presupuesto compartido estaba agotado. */
  budgetWaits?: number
  /** Ciclo 9: el presupuesto compartido no estaba disponible (entorno real): consultas detenidas. */
  budgetUnavailable?: boolean
  retries429: number
  retriesServer: number
  timeouts: number
}

export interface RiotClient {
  get(url: string): Promise<Response>
  /** Contadores de la ejecución (opcional para clientes de prueba). */
  stats?(): RiotClientStats
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

class RequestTimeoutError extends Error {
  constructor() {
    super("Tiempo de espera agotado consultando Riot")
    this.name = "RequestTimeoutError"
  }
}

export function createRiotClient(opts: RiotClientOptions): RiotClient {
  const minInterval = opts.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS
  const maxRetries = opts.maxRetries ?? DEFAULT_MAX_RETRIES
  const serverRetries = opts.serverRetries ?? 0
  const backoffBase = opts.backoffBaseMs ?? 1000
  const windows = opts.rateLimits ?? []
  const now = opts.now ?? Date.now
  const sleep = opts.sleep ?? defaultSleep
  const doFetch = opts.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))
  const state = opts.state ?? sharedState
  const stats: RiotClientStats = { requests: 0, retries429: 0, retriesServer: 0, timeouts: 0, byHost: {} }

  /** Estado de ritmo: global (comportamiento anterior) o del host de la URL (ciclo 9). */
  function bucket(url: string): { lastRequestAt: number; history: number[] } {
    if (!opts.perHost) {
      state.history ??= []
      return state as { lastRequestAt: number; history: number[] }
    }
    let host = "riot"
    try { host = new URL(url).host } catch { /* URL relativa en pruebas */ }
    state.hosts ??= {}
    return (state.hosts[host] ??= { lastRequestAt: 0, history: [] })
  }
  const hostOf = (url: string) => { try { return new URL(url).host } catch { return "riot" } }

  /** Primer instante en que todas las ventanas admiten otra solicitud. */
  function windowReadyAt(t: number, b: { history: number[] }): number {
    if (windows.length === 0) return t
    const history = b.history
    const longest = Math.max(...windows.map((w) => w.windowMs))
    while (history.length > 0 && history[0] <= t - longest) history.shift()
    let ready = t
    for (const w of windows) {
      const inWindow = history.filter((h) => h > t - w.windowMs)
      if (inWindow.length >= w.max) ready = Math.max(ready, inWindow[inWindow.length - w.max] + w.windowMs)
    }
    return ready
  }

  async function waitTurn(url: string) {
    if (opts.maxRequests != null && stats.requests >= opts.maxRequests) throw new DeadlineReachedError()
    const b = bucket(url)
    const base = Math.max(now(), b.lastRequestAt + minInterval)
    const startAt = windowReadyAt(base, b)
    // Presupuesto agotado para esta ejecución: se pospone (lo pendiente sigue en la próxima), no se pierde.
    if (startAt + REQUEST_RESERVE_MS > opts.deadlineMs) throw new DeadlineReachedError()
    const wait = startAt - now()
    if (wait > 0) await sleep(wait)
    if (opts.reserve) {
      // Presupuesto compartido: sin cupo, se espera 1 s y se reintenta; si no alcanza, se pospone.
      let decision: "granted" | "denied" | "unavailable" | "blocked"
      while ((decision = await opts.reserve(hostOf(url))) === "denied") {
        if (now() + BUDGET_RETRY_MS + REQUEST_RESERVE_MS > opts.deadlineMs) throw new DeadlineReachedError()
        stats.budgetWaits = (stats.budgetWaits ?? 0) + 1
        await sleep(BUDGET_RETRY_MS)
      }
      // Entorno real sin presupuesto compartido: no se consulta Riot; el trabajo se pospone (sin limitador local).
      if (decision === "blocked") {
        stats.budgetUnavailable = true
        throw new RiotBudgetUnavailableError()
      }
    }
    b.lastRequestAt = now()
    if (windows.length > 0) b.history.push(b.lastRequestAt)
    stats.requests++
    const host = hostOf(url)
    stats.byHost![host] = (stats.byHost![host] ?? 0) + 1
  }

  async function fetchOnce(url: string): Promise<Response> {
    const init: RequestInit = { headers: { "X-Riot-Token": process.env.RIOT_API_KEY ?? "" }, cache: "no-store" }
    if (!opts.timeoutMs) return doFetch(url, init)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs)
    try {
      return await doFetch(url, { ...init, signal: controller.signal })
    } catch (err) {
      if (controller.signal.aborted) throw new RequestTimeoutError()
      throw err
    } finally {
      clearTimeout(timer)
    }
  }

  /** Espera del backoff ante 5xx/timeout; lanza DeadlineReachedError si no alcanza. */
  async function backoff(serverAttempt: number) {
    const waitMs = backoffBase * 2 ** serverAttempt
    if (now() + waitMs + REQUEST_RESERVE_MS > opts.deadlineMs) throw new DeadlineReachedError()
    await sleep(waitMs)
  }

  return {
    stats: () => ({ ...stats, byHost: { ...stats.byHost } }),
    async get(url: string): Promise<Response> {
      let serverAttempt = 0
      for (let attempt = 0; ; attempt++) {
        await waitTurn(url)
        let res: Response
        try {
          res = await fetchOnce(url)
        } catch (err) {
          if (err instanceof RequestTimeoutError) stats.timeouts++
          if (serverAttempt >= serverRetries) throw err
          stats.retriesServer++
          await backoff(serverAttempt++)
          continue
        }
        if (opts.abortOnAuthError && (res.status === 401 || res.status === 403)) throw new RiotAuthError(res.status)
        if (res.status >= 500 && serverAttempt < serverRetries) {
          stats.retriesServer++
          await backoff(serverAttempt++)
          continue
        }
        if (res.status !== 429 || attempt >= maxRetries) return res

        const retryAfterSec = parseInt(res.headers.get("Retry-After") ?? "", 10)
        const waitMs = (Number.isFinite(retryAfterSec) && retryAfterSec >= 0 ? retryAfterSec : DEFAULT_RETRY_AFTER_SEC) * 1000
        if (now() + waitMs + REQUEST_RESERVE_MS > opts.deadlineMs) throw new DeadlineReachedError()
        stats.retries429++
        // El límite es por app key (y región): las siguientes llamadas también deben esperar.
        bucket(url).lastRequestAt = now() + waitMs - minInterval
      }
    },
  }
}

// ─────────────────────────────── Configuración por entorno ───────────────────────────────

/**
 * RF-C7-06 — Valores por defecto SEGUROS para una clave de desarrollo (20 req/1 s y 100 req/2 min):
 * 1 solicitud cada 1,3 s (≈ 92 cada 2 min, < 100) y las mismas ventanas de Riot como resguardo.
 * Con una clave de producción se ajustan por entorno sin tocar el código.
 */
export interface RiotClientConfig {
  minIntervalMs: number
  rateLimits: RateWindow[]
  maxRetries: number
  serverRetries: number
  timeoutMs: number
  maxRequests: number | null
}

/**
 * Ciclo 9 — Márgenes internos bajo el límite de la clave (20/1 s y 100/120 s por región): 15/1 s y
 * 80/120 s, por host. El resto (20 solicitudes cada 2 min) queda de reserva para procedimientos
 * manuales (importación, cierre) y para reintentos.
 */
export const DEFAULT_RIOT_RATE_LIMITS = "15:1,80:120"
/** Ciclo 9: los trabajos ya no dependen del espaciado fijo de 1,3 s (las ventanas por host mandan). */
export const JOB_MIN_INTERVAL_MS = 70
/** Ventana más larga del límite de Riot: el presupuesto compartido se mide sobre ella. */
export const RIOT_BUDGET_WINDOW_MS = 120_000

/** "20:1,100:120" → ventanas (cantidad:segundos). Entradas inválidas → null. */
export function parseRateLimits(raw: string | undefined): RateWindow[] | null {
  const v = raw?.trim()
  if (!v) return null
  const out: RateWindow[] = []
  for (const part of v.split(",")) {
    const m = /^\s*(\d{1,6}):(\d{1,6})\s*$/.exec(part)
    if (!m || Number(m[1]) < 1 || Number(m[2]) < 1) return null
    out.push({ max: Number(m[1]), windowMs: Number(m[2]) * 1000 })
  }
  return out
}

function intEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  const v = raw?.trim()
  if (!v || !/^\d+$/.test(v)) return fallback
  const n = Number(v)
  return n < min || n > max ? fallback : n
}

export function readRiotClientConfig(env: Record<string, string | undefined> = process.env): RiotClientConfig {
  const maxReq = env.RIOT_MAX_REQUESTS_PER_RUN?.trim()
  return {
    minIntervalMs: intEnv(env.RIOT_MIN_INTERVAL_MS, JOB_MIN_INTERVAL_MS, 0, 60_000),
    rateLimits: parseRateLimits(env.RIOT_RATE_LIMITS) ?? parseRateLimits(DEFAULT_RIOT_RATE_LIMITS)!,
    maxRetries: intEnv(env.RIOT_MAX_RETRIES, DEFAULT_MAX_RETRIES, 0, 10),
    serverRetries: intEnv(env.RIOT_SERVER_RETRIES, 2, 0, 5),
    timeoutMs: intEnv(env.RIOT_REQUEST_TIMEOUT_MS, 10_000, 1000, 60_000),
    maxRequests: maxReq && /^\d+$/.test(maxReq) && Number(maxReq) > 0 ? Number(maxReq) : null,
  }
}

/**
 * Ciclo 9 — Estado inicial del limitador a partir de lo consumido por ejecuciones recientes (de
 * cualquier instancia: el registro está en Neon). Cada solicitud se cuenta en el instante en que
 * terminó su ejecución (conservador): ocupa la ventana hasta 120 s después.
 */
export function seedRiotState(recent: { finishedAtMs: number; byHost: Record<string, number> }[]): RiotClientState {
  const hosts: NonNullable<RiotClientState["hosts"]> = {}
  for (const run of recent) {
    for (const [host, n] of Object.entries(run.byHost)) {
      const b = (hosts[host] ??= { lastRequestAt: 0, history: [] })
      for (let i = 0; i < Math.min(n, 1000); i++) b.history.push(run.finishedAtMs)
      b.lastRequestAt = Math.max(b.lastRequestAt, run.finishedAtMs)
    }
  }
  for (const b of Object.values(hosts)) b.history.sort((x, y) => x - y)
  return { lastRequestAt: 0, history: [], hosts }
}

/** Cliente de los trabajos programados: configuración por entorno, ventanas por host y abortar ante 401/403. */
export function createJobRiotClient(
  deadlineMs: number,
  overrides: Partial<RiotClientOptions> = {},
  env: Record<string, string | undefined> = process.env,
): RiotClient {
  const cfg = readRiotClientConfig(env)
  return createRiotClient({ ...cfg, deadlineMs, abortOnAuthError: true, perHost: true, state: { lastRequestAt: 0, history: [], hosts: {} }, ...overrides })
}
