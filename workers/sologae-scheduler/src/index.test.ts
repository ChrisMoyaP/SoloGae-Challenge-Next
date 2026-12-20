import { afterEach, describe, expect, it, vi } from "vitest"
import worker, { adaptiveTasks, configError, handleScheduled, parseWindow, runTask, taskForCron, type Env } from "./index"

const SECRET = "x".repeat(40)
const env: Env = { TARGET_BASE_URL: "https://sologae.example", SCHEDULER_SECRET: SECRET }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("REQ-RF-C7-01 sologae-scheduler", () => {
  it("decide la tarea por event.cron (valores por defecto y configurables)", () => {
    expect(taskForCron("*/15 * * * *", env)).toBe("ingest")
    expect(taskForCron("*/30  *  * * *", env)).toBe("snapshot")
    expect(taskForCron("0 9 * * *", env)).toBeNull()
    expect(taskForCron("*/10 * * * *", { ...env, INGEST_CRON: "*/10 * * * *" })).toBe("ingest")
  })

  it("valida la configuración sin exponer valores", () => {
    expect(configError(env)).toBeNull()
    expect(configError({ ...env, SCHEDULER_SECRET: "corto" })).toMatch(/SCHEDULER_SECRET/)
    expect(configError({ ...env, TARGET_BASE_URL: "http://sologae.example" })).toMatch(/https/)
    expect(configError({ ...env, TARGET_BASE_URL: "http://localhost:3000" })).toBeNull()
    expect(configError({ ...env, TARGET_BASE_URL: "no-es-url" })).toMatch(/inválida/)
    expect(JSON.stringify(configError({ ...env, SCHEDULER_SECRET: "zq9-valor" }))).not.toContain("zq9-valor")
  })

  it("POST al endpoint con Bearer y origen scheduler", async () => {
    const fetchImpl = vi.fn(async () => json({ status: "success" }))
    const r = await runTask("snapshot", env, fetchImpl as unknown as typeof fetch)
    expect(r).toMatchObject({ task: "snapshot", outcome: "ok", status: 200 })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://sologae.example/api/jobs/snapshot")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRET}`)
    expect((init.headers as Record<string, string>)["X-SoloGae-Source"]).toBe("scheduler")
  })

  it("clasifica incompleto, omitido, lease ocupado (409) y errores HTTP", async () => {
    const f = (res: Response) => (async () => res) as unknown as typeof fetch
    expect((await runTask("ingest", env, f(json({ status: "incomplete" })))).outcome).toBe("incomplete")
    expect((await runTask("ingest", env, f(json({ status: "skipped" })))).outcome).toBe("skipped")
    expect((await runTask("ingest", env, f(json({ status: "busy" }, 409))))).toMatchObject({ outcome: "busy", status: 409 })
    expect(await runTask("ingest", env, f(json({ status: "failed", errorCode: "riot_key_invalid" }, 500)))).toMatchObject({ outcome: "error", status: 500, reason: "riot_key_invalid" })
    expect(await runTask("ingest", env, f(json({ error: "Unauthorized" }, 401)))).toMatchObject({ outcome: "error", status: 401 })
  })

  it("timeout con AbortController y errores de red", async () => {
    const hanging = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
    }))
    const r = await runTask("ingest", { ...env, REQUEST_TIMEOUT_MS: "1000" }, hanging as unknown as typeof fetch)
    expect(r).toMatchObject({ outcome: "error", reason: "timeout" })
    const broken = (async () => { throw new TypeError("fetch failed") }) as unknown as typeof fetch
    expect(await runTask("ingest", env, broken)).toMatchObject({ outcome: "error", reason: "TypeError" })
  })

  it("sin configuración no llama a Vercel", async () => {
    const fetchImpl = vi.fn()
    const r = await runTask("ingest", { TARGET_BASE_URL: "https://x.example" }, fetchImpl as unknown as typeof fetch)
    expect(r.outcome).toBe("error")
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it("los logs nunca incluyen el secreto", async () => {
    const logs: string[] = []
    vi.spyOn(console, "log").mockImplementation((m: string) => { logs.push(m) })
    vi.spyOn(console, "error").mockImplementation((m: string) => { logs.push(m) })
    await handleScheduled({ cron: "*/15 * * * *", scheduledTime: 0 }, env, (async () => json({ status: "success" })) as unknown as typeof fetch)
    await handleScheduled({ cron: "*/15 * * * *", scheduledTime: 0 }, env, (async () => json({}, 500)) as unknown as typeof fetch)
    await handleScheduled({ cron: "1 1 * * *", scheduledTime: 0 }, env)
    expect(logs).toHaveLength(3)
    expect(logs.join("\n")).not.toContain(SECRET)
  })

  it("fetch público → 404 y scheduled usa waitUntil", async () => {
    expect((await worker.fetch()).status).toBe(404)
    const waits: Promise<unknown>[] = []
    vi.spyOn(console, "error").mockImplementation(() => {})
    await worker.scheduled({ cron: "0 0 1 1 *", scheduledTime: 0 }, env, { waitUntil: (p) => waits.push(p) })
    expect(waits).toHaveLength(1)
    await Promise.all(waits)
  })
})

describe("Ciclo 9 — modo adaptativo (un cron cada 2 min)", () => {
  const env = { ADAPTIVE_CRON: "*/2 * * * *", FAST_WINDOW: "16-02", IDLE_EVERY_MIN: "15" }
  // 2027-01-20 en Chile (UTC-3 en verano): 22:00 UTC = 19:00 local.
  const at = (utc: string) => Date.parse(utc)
  it("dentro de la ventana rápida: ingesta en cada disparo; snapshot a los :00 y :30 (primero)", () => {
    expect(adaptiveTasks(at("2027-01-20T22:02:00Z"), env)).toEqual(["ingest"])
    expect(adaptiveTasks(at("2027-01-20T22:30:00Z"), env)).toEqual(["snapshot", "ingest"])
  })
  it("fuera de la ventana: ingesta solo cada 15 min; la ventana cruza la medianoche", () => {
    // 13:00 UTC = 10:00 local.
    expect(adaptiveTasks(at("2027-01-20T13:02:00Z"), env)).toEqual([])
    expect(adaptiveTasks(at("2027-01-20T13:15:00Z"), env)).toEqual(["ingest"])
    expect(adaptiveTasks(at("2027-01-20T13:30:00Z"), env)).toEqual(["snapshot", "ingest"])
    // 04:30 UTC = 01:30 local (dentro de 16-02).
    expect(adaptiveTasks(at("2027-01-21T04:32:00Z"), env)).toEqual(["ingest"])
  })
  it("valores inválidos → ventana 16-02 y reposo de 15 min", () => {
    expect(parseWindow("x")).toEqual([16, 2])
    expect(adaptiveTasks(at("2027-01-20T13:04:00Z"), { ...env, FAST_WINDOW: "x", IDLE_EVERY_MIN: "999" })).toEqual([])
  })
  it("handleScheduled ejecuta las tareas en orden y sin cron legado asociado", async () => {
    const calls: string[] = []
    const fetchImpl = (async (url: string) => { calls.push(url); return new Response(JSON.stringify({ status: "success" }), { status: 200 }) }) as unknown as typeof fetch
    const r = await handleScheduled({ cron: "*/2 * * * *", scheduledTime: at("2027-01-20T22:30:00Z") },
      { ...env, SCHEDULER_SECRET: "x".repeat(40), TARGET_BASE_URL: "https://preview.example.vercel.app" }, fetchImpl)
    expect(Array.isArray(r) && r.map((x) => x.task)).toEqual(["snapshot", "ingest"])
    expect(calls.map((u) => u.split("/api/jobs/")[1])).toEqual(["snapshot", "ingest"])
  })
})
