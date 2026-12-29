import { describe, it, expect, vi } from "vitest"
import { DeadlineReachedError, createRiotClient } from "./riotClient"

function setup(responses: Response[], deadlineOffset = 60_000) {
  let clock = 0
  const sleeps: number[] = []
  const fetchImpl = vi.fn(async () => responses.shift() ?? new Response("[]", { status: 200 }))
  const client = createRiotClient({
    deadlineMs: deadlineOffset,
    minIntervalMs: 1300,
    now: () => clock,
    sleep: async (ms) => { sleeps.push(ms); clock += ms },
    fetchImpl: fetchImpl as unknown as typeof fetch,
    state: { lastRequestAt: -10_000 },
  })
  return { client, sleeps, fetchImpl }
}

describe("createRiotClient", () => {
  it("espacia las llamadas según el intervalo mínimo", async () => {
    const { client, sleeps } = setup([])
    await client.get("u1")
    await client.get("u2")
    expect(sleeps).toEqual([1300])
  })

  it("respeta Retry-After en 429 y reintenta", async () => {
    const { client, sleeps, fetchImpl } = setup([
      new Response("", { status: 429, headers: { "Retry-After": "7" } }),
      new Response("[]", { status: 200 }),
    ])
    const res = await client.get("u")
    expect(res.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(sleeps[0]).toBe(7000)
  })

  it("devuelve el 429 tras agotar los reintentos (sin bucle infinito)", async () => {
    const r429 = () => new Response("", { status: 429, headers: { "Retry-After": "1" } })
    const { client, fetchImpl } = setup([r429(), r429(), r429(), r429(), r429()])
    const res = await client.get("u")
    expect(res.status).toBe(429)
    expect(fetchImpl).toHaveBeenCalledTimes(4)
  })

  it("lanza DeadlineReachedError si no queda presupuesto", async () => {
    const { client, fetchImpl } = setup([], 4000)
    await expect(client.get("u")).rejects.toBeInstanceOf(DeadlineReachedError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("no espera un Retry-After que supere el deadline", async () => {
    const { client } = setup([new Response("", { status: 429, headers: { "Retry-After": "120" } })], 60_000)
    await expect(client.get("u")).rejects.toBeInstanceOf(DeadlineReachedError)
  })
})

// ─────────────────────────────── RF-C7-06 ───────────────────────────────
import { RiotAuthError, createJobRiotClient, parseRateLimits, readRiotClientConfig, seedRiotState, type RiotClientOptions } from "./riotClient"

function setupC7(responses: (Response | Error)[], extra: Partial<RiotClientOptions> = {}) {
  let clock = 0
  const sleeps: number[] = []
  const fetchImpl = vi.fn(async () => {
    const next = responses.shift() ?? new Response("[]", { status: 200 })
    if (next instanceof Error) throw next
    return next
  })
  const client = createRiotClient({
    deadlineMs: 10 * 60_000, minIntervalMs: 0, now: () => clock,
    sleep: async (ms) => { sleeps.push(ms); clock += ms },
    fetchImpl: fetchImpl as unknown as typeof fetch, state: { lastRequestAt: -10_000, history: [] }, ...extra,
  })
  return { client, sleeps, fetchImpl }
}

describe("REQ-RF-C7-06 cliente de Riot centralizado", () => {
  it("5xx: reintentos limitados con backoff exponencial y luego devuelve la respuesta", async () => {
    const r503 = () => new Response("", { status: 503 })
    const { client, sleeps, fetchImpl } = setupC7([r503(), r503(), r503(), r503()], { serverRetries: 2, backoffBaseMs: 1000 })
    const res = await client.get("u")
    expect(res.status).toBe(503)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(sleeps).toEqual([1000, 2000])
    expect(client.stats?.().retriesServer).toBe(2)
  })

  it("5xx transitorio: se recupera tras un reintento", async () => {
    const { client, fetchImpl } = setupC7([new Response("", { status: 502 }), new Response("[]", { status: 200 })], { serverRetries: 2 })
    expect((await client.get("u")).status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it("sin serverRetries (por omisión) el 5xx se devuelve sin reintentar (comportamiento anterior)", async () => {
    const { client, fetchImpl } = setupC7([new Response("", { status: 500 })])
    expect((await client.get("u")).status).toBe(500)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("401/403 con abortOnAuthError: RiotAuthError clasificado, sin reintentos", async () => {
    for (const status of [401, 403]) {
      const { client, fetchImpl } = setupC7([new Response("", { status }), new Response("[]")], { abortOnAuthError: true, serverRetries: 3 })
      const err = await client.get("u").catch((e: unknown) => e)
      expect(err).toBeInstanceOf(RiotAuthError)
      expect((err as RiotAuthError).code).toBe("riot_key_invalid")
      expect((err as RiotAuthError).message).toBe("Clave de Riot inválida o expirada")
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    }
  })

  it("401 sin abortOnAuthError se devuelve como respuesta (cierre del ciclo 6 sin cambios)", async () => {
    const { client } = setupC7([new Response("", { status: 401 })])
    expect((await client.get("u")).status).toBe(401)
  })

  it("timeout por solicitud: reintenta y luego propaga el error", async () => {
    const hanging = vi.fn((_u: string, init?: RequestInit) => new Promise<Response>((_r, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
    }))
    vi.useFakeTimers()
    const client = createRiotClient({
      deadlineMs: Number.MAX_SAFE_INTEGER, minIntervalMs: 0, timeoutMs: 1000, serverRetries: 1, backoffBaseMs: 0,
      sleep: async () => {}, fetchImpl: hanging as unknown as typeof fetch, state: { lastRequestAt: 0 },
    })
    const p = client.get("u").catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(1000)
    const err = await p
    vi.useRealTimers()
    expect((err as Error).name).toBe("RequestTimeoutError")
    expect(hanging).toHaveBeenCalledTimes(2)
    expect(client.stats?.().timeouts).toBe(2)
  })

  it("ventanas de límite (20:1,100:120): espera cuando se llena una ventana", async () => {
    const { client, sleeps } = setupC7([], { rateLimits: [{ max: 2, windowMs: 1000 }] })
    await client.get("a")
    await client.get("b")
    await client.get("c")
    expect(sleeps).toEqual([1000])
  })

  it("429 con Retry-After y backoff se cuenta en las estadísticas", async () => {
    const { client } = setupC7([new Response("", { status: 429, headers: { "Retry-After": "2" } }), new Response("[]")])
    expect((await client.get("u")).status).toBe(200)
    expect(client.stats?.().retries429).toBe(1)
  })

  it("tope de solicitudes por ejecución → DeadlineReachedError (continúa en la siguiente)", async () => {
    const { client } = setupC7([], { maxRequests: 2 })
    await client.get("a")
    await client.get("b")
    await expect(client.get("c")).rejects.toBeInstanceOf(DeadlineReachedError)
  })

  it("configuración por entorno con márgenes internos bajo el límite de la clave (ciclo 9: 15/1 s y 80/120 s)", () => {
    expect(readRiotClientConfig({})).toEqual({
      minIntervalMs: 70, rateLimits: [{ max: 15, windowMs: 1000 }, { max: 80, windowMs: 120_000 }],
      maxRetries: 3, serverRetries: 2, timeoutMs: 10_000, maxRequests: null,
    })
    const prod = readRiotClientConfig({ RIOT_MIN_INTERVAL_MS: "25", RIOT_RATE_LIMITS: "500:10,30000:600", RIOT_MAX_RETRIES: "5", RIOT_SERVER_RETRIES: "1", RIOT_REQUEST_TIMEOUT_MS: "5000", RIOT_MAX_REQUESTS_PER_RUN: "400" })
    expect(prod).toEqual({ minIntervalMs: 25, rateLimits: [{ max: 500, windowMs: 10_000 }, { max: 30000, windowMs: 600_000 }], maxRetries: 5, serverRetries: 1, timeoutMs: 5000, maxRequests: 400 })
    // Valores inválidos → por defecto (nunca más agresivo por error de configuración).
    expect(readRiotClientConfig({ RIOT_MIN_INTERVAL_MS: "-1", RIOT_RATE_LIMITS: "abc", RIOT_MAX_RETRIES: "99", RIOT_MAX_REQUESTS_PER_RUN: "0" })).toMatchObject({ minIntervalMs: 70, maxRetries: 3, maxRequests: null })
    expect(parseRateLimits("0:1")).toBeNull()
    expect(parseRateLimits(undefined)).toBeNull()
  })

  it("createJobRiotClient aborta ante 401", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 401 }))
    const client = createJobRiotClient(Number.MAX_SAFE_INTEGER, { fetchImpl: fetchImpl as unknown as typeof fetch, minIntervalMs: 0, rateLimits: [], state: { lastRequestAt: 0 } }, {})
    await expect(client.get("u")).rejects.toBeInstanceOf(RiotAuthError)
  })
})

describe("Ciclo 9 — presupuesto por host y compartido entre ejecuciones", () => {
  it("las ventanas son independientes por host y el consumo previo (de otra instancia) se respeta", async () => {
    let t = 1_000_000
    const sleep = vi.fn(async (ms: number) => { t += ms })
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }))
    const seed = seedRiotState([{ finishedAtMs: t - 30_000, byHost: { "la2.api.riotgames.com": 80 } }])
    const client = createRiotClient({
      deadlineMs: Number.MAX_SAFE_INTEGER, perHost: true, minIntervalMs: 0, now: () => t, sleep,
      fetchImpl: fetchImpl as unknown as typeof fetch, rateLimits: [{ max: 15, windowMs: 1000 }, { max: 80, windowMs: 120_000 }], state: seed,
    })
    // Otro host (americas) no espera: su ventana está libre.
    await client.get("https://americas.api.riotgames.com/x")
    expect(sleep).not.toHaveBeenCalled()
    // LA2 ya consumió 80 hace 30 s en otra ejecución: espera hasta que vence esa ventana (90 s).
    await client.get("https://la2.api.riotgames.com/y")
    expect(sleep).toHaveBeenCalledWith(90_000)
    expect(client.stats!().byHost).toEqual({ "americas.api.riotgames.com": 1, "la2.api.riotgames.com": 1 })
  })

  it("si el presupuesto no alcanza antes del deadline, se pospone (DeadlineReachedError) sin consultar", async () => {
    const t = 5_000_000
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }))
    const client = createRiotClient({
      deadlineMs: t + 60_000, perHost: true, minIntervalMs: 0, now: () => t, sleep: async () => {},
      fetchImpl: fetchImpl as unknown as typeof fetch, rateLimits: [{ max: 80, windowMs: 120_000 }],
      state: seedRiotState([{ finishedAtMs: t - 1000, byHost: { "la2.api.riotgames.com": 80 } }]),
    })
    await expect(client.get("https://la2.api.riotgames.com/z")).rejects.toBeInstanceOf(DeadlineReachedError)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe("Ciclo 9 — reserva atómica del presupuesto compartido antes de cada solicitud", () => {
  it("sin cupo espera y reintenta; con cupo consulta; sin tiempo se pospone sin consultar", async () => {
    let t = 1_000_000
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }))
    const answers = ["denied", "denied", "granted"] as const
    let i = 0
    const reserve = vi.fn(async () => answers[Math.min(i++, answers.length - 1)])
    const client = createRiotClient({
      deadlineMs: t + 60_000, perHost: true, minIntervalMs: 0, rateLimits: [], now: () => t, sleep: async (ms) => { t += ms },
      fetchImpl: fetchImpl as unknown as typeof fetch, reserve,
    })
    await client.get("https://la2.api.riotgames.com/a")
    expect(reserve).toHaveBeenCalledTimes(3)
    expect(reserve).toHaveBeenCalledWith("la2.api.riotgames.com")
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(client.stats!().budgetWaits).toBe(2)

    const never = createRiotClient({
      deadlineMs: t + 3000, perHost: true, minIntervalMs: 0, rateLimits: [], now: () => t, sleep: async (ms) => { t += ms },
      fetchImpl: fetchImpl as unknown as typeof fetch, reserve: async () => "denied",
    })
    await expect(never.get("https://la2.api.riotgames.com/b")).rejects.toBeInstanceOf(DeadlineReachedError)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("presupuesto compartido no disponible (sin migración o en la simulación): rige el límite local", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }))
    const client = createRiotClient({
      deadlineMs: Number.MAX_SAFE_INTEGER, perHost: true, minIntervalMs: 0, rateLimits: [], sleep: async () => {},
      fetchImpl: fetchImpl as unknown as typeof fetch, reserve: async () => "unavailable",
    })
    await client.get("https://la2.api.riotgames.com/c")
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
