import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { NextRequest } from "next/server"

const mockState = { enabled: false, mode: "success" as "success" | "provider_error" | "disabled" | "rate_limited" }
vi.mock("@/mock/guard", () => ({ isMockServerEnabled: () => mockState.enabled }))
vi.mock("@/mock/server/store", () => ({ world: () => ({ state: { contact: { mode: mockState.mode } } }) }))
// La ruta no debe usar la base de datos: cualquier uso falla la prueba.
vi.mock("@/lib/db", () => ({ default: () => { throw new Error("La ruta de contacto no debe usar la base de datos") } }))

import { GET, POST } from "./route"
import { contactSubmissions } from "@/lib/contact/server"
import { resetRateLimitBuckets } from "@/lib/rateLimit"

const ENV = {
  CONTACT_ENABLED: "true",
  CONTACT_TO_EMAIL: "org@example.com",
  CONTACT_FROM_EMAIL: "SoloGae <no-reply@example.com>",
  RESEND_API_KEY: "re_test_inerte",
}

let ipCounter = 0
function post(body: unknown, opts: { ip?: string; headers?: Record<string, string>; raw?: string } = {}) {
  return new NextRequest("http://localhost/api/contact", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: "localhost",
      "x-forwarded-for": opts.ip ?? `10.0.0.${++ipCounter}`,
      ...opts.headers,
    },
    body: opts.raw ?? JSON.stringify(body),
  })
}

const valid = (n = 0) => ({
  email: "jugador@example.com",
  reason: "general",
  message: `Hola, tengo una duda sobre el torneo (${n}).`,
  privacyAccepted: true,
  website: "",
})

function stubResend(response: Response | Error = new Response(JSON.stringify({ id: "email-1" }), { status: 200 })) {
  const fetchMock = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response.clone())))
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

describe("RF-104 — /api/contact", () => {
  beforeEach(() => {
    mockState.enabled = false
    mockState.mode = "success"
    contactSubmissions.clear()
    resetRateLimitBuckets()
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe("sin configuración", () => {
    it("GET informa deshabilitado y POST responde 503 sin llamar al proveedor", async () => {
      const fetchMock = stubResend()
      expect(await (await GET()).json()).toEqual({ enabled: false })
      const res = await POST(post(valid()))
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({ status: "unavailable" })
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("CONTACT_ENABLED=true pero sin proveedor configurado → 503", async () => {
      vi.stubEnv("CONTACT_ENABLED", "true")
      vi.stubEnv("RESEND_API_KEY", "")
      expect(await (await GET()).json()).toEqual({ enabled: false })
      expect((await POST(post(valid()))).status).toBe(503)
    })

    it("GET nunca expone la configuración", async () => {
      for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
      const text = JSON.stringify(await (await GET()).json())
      expect(text).toBe('{"enabled":true}')
    })
  })

  describe("con configuración (Resend simulado con fetch)", () => {
    beforeEach(() => {
      for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
    })

    it("envío correcto → 200 solo si el proveedor acepta", async () => {
      const fetchMock = stubResend()
      const res = await POST(post(valid()))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ status: "sent" })
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(fetchMock.mock.calls[0]).toBeDefined()
      const [url] = fetchMock.mock.calls[0] as unknown as [string]
      expect(url).toBe("https://api.resend.com/emails")
    })

    it("error del proveedor → 502 genérico, y permite reintentar", async () => {
      stubResend(new Response('{"message":"detalle interno"}', { status: 500 }))
      const res = await POST(post(valid()))
      expect(res.status).toBe(502)
      const body = await res.json()
      expect(body).toEqual({ status: "error" })
      stubResend()
      expect((await POST(post(valid()))).status).toBe(200)
    })

    it("fallo de red del proveedor → 502", async () => {
      stubResend(new TypeError("fetch failed"))
      expect((await POST(post(valid()))).status).toBe(502)
    })

    it.each([
      ["correo inválido", { email: "no-es-correo" }, "email"],
      ["categoría inválida", { reason: "admin" }, "reason"],
      ["mensaje vacío", { message: "" }, "message"],
      ["mensaje demasiado corto", { message: "corto" }, "message"],
      ["mensaje demasiado largo", { message: "x".repeat(2001) }, "message"],
      ["sin aceptar privacidad", { privacyAccepted: false }, "privacy"],
      ["inyección de cabeceras en el correo", { email: "a@example.com\r\nBcc: x@evil.com" }, "email"],
    ])("%s → 400 sin llamar al proveedor", async (_name, patch, field) => {
      const fetchMock = stubResend()
      const res = await POST(post({ ...valid(), ...patch }))
      expect(res.status).toBe(400)
      const body = await res.json()
      expect(body.status).toBe("invalid")
      expect(body.errors[field]).toBeTruthy()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("JSON inválido, tipo de contenido incorrecto o cuerpo excesivo → rechazado", async () => {
      const fetchMock = stubResend()
      expect((await POST(post(null, { raw: "{no-json" }))).status).toBe(400)
      expect((await POST(post(null, { raw: "[]" }))).status).toBe(400)
      expect((await POST(post(valid(), { headers: { "content-type": "text/plain" } }))).status).toBe(415)
      expect((await POST(post({ ...valid(), relleno: "x".repeat(9000) }))).status).toBe(413)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("rechaza envíos desde otro origen", async () => {
      const fetchMock = stubResend()
      expect((await POST(post(valid(), { headers: { origin: "https://otro-sitio.example" } }))).status).toBe(403)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("honeypot relleno → responde como enviado sin enviar nada", async () => {
      const fetchMock = stubResend()
      const res = await POST(post({ ...valid(), website: "https://spam.example" }))
      expect(res.status).toBe(200)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("solicitud repetida idéntica → 409 y un solo correo", async () => {
      const fetchMock = stubResend()
      expect((await POST(post(valid()))).status).toBe(200)
      const dup = await POST(post(valid()))
      expect(dup.status).toBe(409)
      expect(await dup.json()).toEqual({ status: "duplicate" })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it("Resend ya recibió la consulta (fuera del registro en memoria) → 409 duplicate, no error", async () => {
      stubResend(new Response('{"name":"invalid_idempotent_request"}', { status: 409 }))
      const res = await POST(post(valid()))
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ status: "duplicate" })
    })

    it("rate limiting por IP → 429 con Retry-After", async () => {
      const fetchMock = stubResend()
      for (let i = 0; i < 5; i++) expect((await POST(post(valid(i), { ip: "10.9.9.9" }))).status).toBe(200)
      const res = await POST(post(valid(99), { ip: "10.9.9.9" }))
      expect(res.status).toBe(429)
      expect(res.headers.get("Retry-After")).toMatch(/^\d+$/)
      expect((await res.json()).status).toBe("rate_limited")
      expect(fetchMock).toHaveBeenCalledTimes(5)
    })

    it("las respuestas no se guardan en caché", async () => {
      stubResend()
      expect((await POST(post(valid()))).headers.get("Cache-Control")).toBe("no-store")
    })
  })

  describe("modo simulación: nunca envía correos reales", () => {
    beforeEach(() => {
      mockState.enabled = true
      // Aunque hubiera credenciales configuradas, la simulación no las usa.
      for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
    })

    it.each([
      ["success", 200, "sent"],
      ["provider_error", 502, "error"],
      ["disabled", 503, "unavailable"],
      ["rate_limited", 429, "rate_limited"],
    ] as const)("modo %s → %i %s", async (mode, httpStatus, status) => {
      mockState.mode = mode
      const fetchMock = stubResend()
      const res = await POST(post(valid()))
      expect(res.status).toBe(httpStatus)
      expect((await res.json()).status).toBe(status)
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("modo deshabilitado → GET informa no disponible", async () => {
      mockState.mode = "disabled"
      expect(await (await GET()).json()).toEqual({ enabled: false })
    })

    it("campos inválidos también se validan en simulación", async () => {
      expect((await POST(post({ ...valid(), message: "corto" }))).status).toBe(400)
    })
  })
})
