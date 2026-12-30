import { readFileSync } from "node:fs"
import { afterEach, describe, expect, it, vi } from "vitest"
import worker, { adaptiveTasks, configError, handleScheduled, isWithinActiveWindow, parseWindow, runTask, taskForCron, type Env } from "./index"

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
    // Regla corregida (ciclo 9): con disparos pares, el período de 15 min se ejecuta en el primer disparo
    // del período (:00, :16, :30, :46), no en :15/:45, que nunca se disparan.
    expect(adaptiveTasks(at("2027-01-20T13:16:00Z"), env)).toEqual(["ingest"])
    expect(adaptiveTasks(at("2027-01-20T13:46:00Z"), env)).toEqual(["ingest"])
    expect(adaptiveTasks(at("2027-01-20T13:30:00Z"), env)).toEqual(["snapshot", "ingest"])
    // 04:30 UTC = 01:30 local (dentro de 16-02).
    expect(adaptiveTasks(at("2027-01-21T04:32:00Z"), env)).toEqual(["ingest"])
  })
  it("valores inválidos → ventana 16-02 y reposo de 15 min", () => {
    expect(parseWindow("x")).toEqual([16, 2])
    expect(adaptiveTasks(at("2027-01-20T13:04:00Z"), { ...env, FAST_WINDOW: "x", IDLE_EVERY_MIN: "999" })).toEqual([])
  })
  it("un día completo: snapshots cada 30 min (48) sin depender de la ventana; ingesta 2 min en 16-02 y ~15 min fuera", () => {
    const day0 = at("2027-01-20T03:00:00Z") // 00:00 de Chile
    const runs: { h: number; m: number; tasks: string[] }[] = []
    for (let t = day0; t < day0 + 24 * 3600_000; t += 120_000) {
      const local = new Date(t - 3 * 3600_000)
      runs.push({ h: local.getUTCHours(), m: local.getUTCMinutes(), tasks: adaptiveTasks(t, env) })
    }
    const snaps = runs.filter((r) => r.tasks.includes("snapshot"))
    expect(snaps).toHaveLength(48)
    expect(snaps.every((r) => r.m === 0 || r.m === 30)).toBe(true)
    const fast = runs.filter((r) => r.h >= 16 || r.h < 2)
    expect(fast.every((r) => r.tasks.includes("ingest"))).toBe(true) // 300 disparos
    const idle = runs.filter((r) => r.h >= 2 && r.h < 16 && r.tasks.includes("ingest"))
    expect(idle).toHaveLength(14 * 4) // 4 por hora
    const gaps = idle.slice(1).map((r, i) => (r.h * 60 + r.m) - (idle[i].h * 60 + idle[i].m))
    expect(Math.max(...gaps)).toBeLessThanOrEqual(16)
    // El snapshot siempre va antes que la ingesta en el mismo disparo.
    expect(runs.filter((r) => r.tasks.length === 2).every((r) => r.tasks[0] === "snapshot")).toBe(true)
  })
  it("bypass de Vercel: cabecera solo si está configurado y sin reemplazar el Bearer", async () => {
    const seen: Record<string, string>[] = []
    const fetchImpl = (async (_u: string, init: RequestInit) => { seen.push(init.headers as Record<string, string>); return new Response("{}", { status: 200 }) }) as unknown as typeof fetch
    const base = { SCHEDULER_SECRET: "s".repeat(40), TARGET_BASE_URL: "https://preprod.example.vercel.app" }
    await runTask("ingest", { ...base, VERCEL_BYPASS_SECRET: "b".repeat(32) }, fetchImpl)
    await runTask("ingest", base, fetchImpl)
    expect(seen[0]["x-vercel-protection-bypass"]).toBe("b".repeat(32))
    expect(seen[0].Authorization).toBe(`Bearer ${"s".repeat(40)}`)
    expect(seen[1]["x-vercel-protection-bypass"]).toBeUndefined()
    const blocked = (async () => new Response("<html>login</html>", { status: 401 })) as unknown as typeof fetch
    const r = await runTask("ingest", base, blocked)
    expect(r.outcome === "error" && r.reason).toMatch(/protección de Vercel/)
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

describe("Ventana del torneo con la configuración real de wrangler.toml", () => {
  const toml = readFileSync("wrangler.toml", "utf8")
  const v = (k: string) => new RegExp(`^${k} = "([^"]+)"`, "m").exec(toml)![1]
  const crons = JSON.parse(/^crons = (\[.*\])/m.exec(toml)![1]) as string[]
  const cfg: Env = { SCHEDULER_SECRET: SECRET, TARGET_BASE_URL: v("TARGET_BASE_URL"), ADAPTIVE_CRON: v("ADAPTIVE_CRON"), ACTIVE_FROM: v("ACTIVE_FROM"), ACTIVE_UNTIL: v("ACTIVE_UNTIL") }
  const inField = (f: string, n: number) => f === "*" || (f.startsWith("*/") ? n % Number(f.slice(2)) === 0 : f.includes("-") ? n >= Number(f.split("-")[0]) && n <= Number(f.split("-")[1]) : n === Number(f))
  const fires = (d: Date) => crons.filter((c) => {
    const [mi, h, dom, mon] = c.split(" ")
    return inField(mi, d.getUTCMinutes()) && inField(h, d.getUTCHours()) && inField(dom, d.getUTCDate()) && inField(mon, d.getUTCMonth() + 1)
  })

  it("un año completo, minuto a minuto: solo hay disparos útiles entre el 15-ene 20:00 y el 14-feb 21:30, sin repetidos", () => {
    const useful: number[] = []
    let wasted = 0
    let repeated = 0
    for (let t = Date.parse("2026-12-30T00:00:00Z"); t < Date.parse("2027-12-30T00:00:00Z"); t += 60_000) {
      const n = fires(new Date(t)).length
      if (n > 1) repeated++
      if (n && isWithinActiveWindow(t, cfg)) useful.push(t)
      else if (n) wasted++
    }
    expect(repeated).toBe(0)
    expect(new Date(useful[0]).toISOString()).toBe("2027-01-15T23:00:00.000Z")
    expect(new Date(useful.at(-1)!).toISOString()).toBe("2027-02-15T00:28:00.000Z")
    expect(useful.slice(1).every((t, i) => t - useful[i] === 120_000)).toBe(true)
    expect(wasted).toBe(15) // 21:30 a 21:58 del último día: el Worker despierta, pero no llama a nadie
  })

  it("fuera de la ventana no llama a Vercel; dentro, sí", async () => {
    const calls: string[] = []
    const f = (async (u: string) => { calls.push(u); return json({ status: "success" }) }) as unknown as typeof fetch
    const at = (iso: string) => handleScheduled({ cron: crons[0], scheduledTime: Date.parse(iso) }, cfg, f)
    vi.spyOn(console, "log").mockImplementation(() => {})
    await at("2027-01-15T19:58:00-03:00")
    await at("2027-02-14T21:30:00-03:00")
    expect(calls).toEqual([])
    await at("2027-01-15T20:00:00-03:00")
    expect(calls).toEqual(["https://www.sologae-challenge.cl/api/jobs/snapshot", "https://www.sologae-challenge.cl/api/jobs/ingest"])
  })

  it("una fecha mal escrita detiene las llamadas", () => {
    expect(configError({ ...cfg, ACTIVE_FROM: "15 de enero" })).toMatch(/ACTIVE_FROM/)
  })
})
