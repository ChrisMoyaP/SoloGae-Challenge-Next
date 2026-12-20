import { NextRequest } from "next/server"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * RF-C6-14 — /api/admin/closure: autorización exclusiva (falla cerrado), validación de entrada y
 * errores controlados. La lógica del cierre se prueba en src/mock/server/closureFlow.test.ts.
 */
vi.mock("@/lib/db", () => ({ default: vi.fn(() => Promise.reject(new Error("sin base en pruebas"))) }))

const SECRET = "s".repeat(40)
let service: typeof import("@/lib/closure/service")
let repository: typeof import("@/lib/closure/repository")
let route: typeof import("./route")

function req(method: "GET" | "POST", body?: unknown, auth: string | null = `Bearer ${SECRET}`) {
  return new NextRequest("http://localhost/api/admin/closure", {
    method,
    headers: auth ? { authorization: auth, "content-type": "application/json" } : { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  })
}

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_EVENT_START", "2026-11-23T00:00:00-03:00")
  vi.stubEnv("NEXT_PUBLIC_EVENT_END", "2026-12-01T00:00:00-03:00")
  service = await import("@/lib/closure/service")
  repository = await import("@/lib/closure/repository")
  route = await import("./route")
})

afterAll(() => {
  service.setClosureRepositoryForTests(undefined)
  vi.unstubAllEnvs()
})

beforeEach(() => {
  vi.stubEnv("ADMIN_CLOSURE_SECRET", SECRET)
  const state = repository.emptyMemoryClosure()
  service.setClosureRepositoryForTests(repository.memoryClosureRepository(() => state, () => [], () => "k"))
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("RF-C6-14 /api/admin/closure", () => {
  it("sin secreto configurado, con secreto débil o token incorrecto → 401", async () => {
    expect((await route.GET(req("GET", undefined, null))).status).toBe(401)
    expect((await route.POST(req("POST", { action: "capture" }, "Bearer otro"))).status).toBe(401)
    vi.stubEnv("ADMIN_CLOSURE_SECRET", "")
    expect((await route.GET(req("GET"))).status).toBe(401)
    vi.stubEnv("ADMIN_CLOSURE_SECRET", "corto")
    expect((await route.GET(req("GET"))).status).toBe(401)
  })

  it("no disponible si el entorno no tiene cierre (DEMO) → 503", async () => {
    service.setClosureRepositoryForTests(null)
    expect((await route.GET(req("GET"))).status).toBe(503)
  })

  it("estado sin cierre iniciado", async () => {
    const res = await route.GET(req("GET"))
    expect(res.status).toBe(200)
    expect(res.headers.get("Cache-Control")).toBe("no-store")
    expect(await res.json()).toMatchObject({ status: "open", complete: false, pending: [] })
  })

  it("valida la entrada: JSON, acción, confirmación y datos de la resolución", async () => {
    expect((await route.POST(req("POST", "{no json"))).status).toBe(400)
    expect((await route.POST(req("POST", { action: "borrar" }))).status).toBe(400)
    expect((await route.POST(req("POST", { action: "approve", actor: "Org" }))).status).toBe(400)
    expect((await route.POST(req("POST", { action: "resolve", gameName: "A" }))).status).toBe(400)
    expect((await route.POST(req("POST", "x".repeat(9000)))).status).toBe(413)
  })

  it("errores controlados del procedimiento: capturar antes del fin o aprobar sin captura → 409", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(Date.parse("2026-11-30T12:00:00-03:00"))
    const early = await route.POST(req("POST", { action: "capture" }))
    expect(early.status).toBe(409)
    expect((await early.json()).error).toMatch(/aún no termina/)
    vi.setSystemTime(Date.parse("2026-12-02T12:00:00-03:00"))
    const approve = await route.POST(req("POST", { action: "approve", actor: "Org", confirm: true }))
    expect(approve.status).toBe(409)
    expect((await route.POST(req("POST", { action: "resolve", gameName: "A", tagLine: "B", soloQ: null, evidence: "evidencia suficiente" }))).status).toBe(409)
  })
})
