import { afterEach, describe, expect, it, vi } from "vitest"
import worker, { configError, handleScheduled, runTask, taskForCron, type Env } from "./index"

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
