import { describe, it, expect, vi, afterEach } from "vitest"
import {
  buildContactEmail,
  contactFingerprint,
  headerSafe,
  readContactConfig,
  RecentSubmissions,
  sendWithResend,
} from "./server"

const config = { to: "org@example.com", from: "SoloGae <no-reply@example.com>", apiKey: "re_test_inerte" }
const input = { email: "jugador@example.com", reason: "pagos" as const, message: "<b>Hola</b>\nsegunda línea" }

describe("RF-104 — configuración del envío", () => {
  it("queda deshabilitado si CONTACT_ENABLED no es true", () => {
    expect(readContactConfig({})).toEqual({ enabled: false, reason: "disabled" })
    expect(readContactConfig({ CONTACT_ENABLED: "false", CONTACT_TO_EMAIL: "a@b.cl", CONTACT_FROM_EMAIL: "c@d.cl", RESEND_API_KEY: "k" }).enabled).toBe(false)
  })

  it("queda deshabilitado si falta o es inválida alguna variable", () => {
    const full = { CONTACT_ENABLED: "true", CONTACT_TO_EMAIL: "a@b.cl", CONTACT_FROM_EMAIL: "SoloGae <c@d.cl>", RESEND_API_KEY: "k" }
    expect(readContactConfig(full).enabled).toBe(true)
    for (const key of ["CONTACT_TO_EMAIL", "CONTACT_FROM_EMAIL", "RESEND_API_KEY"] as const) {
      expect(readContactConfig({ ...full, [key]: "" })).toEqual({ enabled: false, reason: "missing_config" })
    }
    expect(readContactConfig({ ...full, CONTACT_TO_EMAIL: "no-es-correo" }).enabled).toBe(false)
    expect(readContactConfig({ ...full, CONTACT_FROM_EMAIL: "x\r\nBcc: y@z.cl" }).enabled).toBe(false)
  })
})

describe("RF-104 — formato del correo", () => {
  it("arma asunto, Reply-To y cuerpo en texto plano con la hora de Chile", () => {
    const mail = buildContactEmail(input, new Date("2027-02-16T02:59:30Z"))
    expect(mail.subject).toBe("[SoloGae] Nueva consulta — Pagos y premios")
    expect(mail.replyTo).toBe("jugador@example.com")
    expect(mail.text).toContain("Correo: jugador@example.com")
    expect(mail.text).toContain("Motivo: Pagos y premios")
    expect(mail.text).toContain("Recibida: 15 de febrero de 2027, 23:59 h (hora de Chile)")
    // El HTML del usuario se envía tal cual como texto: nunca se interpreta.
    expect(mail.text).toContain("<b>Hola</b>\nsegunda línea")
  })

  it("headerSafe elimina saltos de línea (inyección de cabeceras)", () => {
    expect(headerSafe("Asunto\r\nBcc: x@y.cl")).toBe("Asunto Bcc: x@y.cl")
  })
})

describe("RF-104 — envío con Resend (fetch simulado, sin correos reales)", () => {
  afterEach(() => vi.restoreAllMocks())

  it("envía a la API HTTPS de Resend con remitente autorizado, destino y Reply-To", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "email-123" }), { status: 200 }))
    const mail = buildContactEmail(input, new Date())
    await expect(sendWithResend(config, mail, "idem-1", fetchMock)).resolves.toBe("sent")
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe("https://api.resend.com/emails")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_inerte")
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("idem-1")
    const body = JSON.parse(String(init.body))
    expect(body).toMatchObject({ from: config.from, to: [config.to], reply_to: "jugador@example.com", subject: mail.subject, text: mail.text })
    expect(body.html).toBeUndefined()
  })

  it("409: solo invalid_idempotent_request es un duplicado; los demás son errores", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const mail = buildContactEmail(input, new Date())
    const send = (body: string) => sendWithResend(config, mail, "k", vi.fn().mockResolvedValue(new Response(body, { status: 409 })))
    await expect(send('{"name":"invalid_idempotent_request"}')).resolves.toBe("duplicate")
    await expect(send('{"name":"concurrent_idempotent_requests"}')).resolves.toBe("provider_error")
    await expect(send("no-json")).resolves.toBe("provider_error")
  })

  it("no informa éxito si el proveedor rechaza, responde sin id o falla la red, y no registra datos personales", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const mail = buildContactEmail(input, new Date())
    await expect(sendWithResend(config, mail, "k", vi.fn().mockResolvedValue(new Response("{}", { status: 422 })))).resolves.toBe("provider_error")
    await expect(sendWithResend(config, mail, "k", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })))).resolves.toBe("provider_error")
    await expect(sendWithResend(config, mail, "k", vi.fn().mockRejectedValue(new TypeError("fetch failed")))).resolves.toBe("provider_error")
    const logged = JSON.stringify(spy.mock.calls)
    expect(logged).not.toContain("jugador@example.com")
    expect(logged).not.toContain("re_test_inerte")
    expect(logged).not.toContain("Hola")
  })
})

describe("RF-104 — envíos duplicados", () => {
  it("detecta una consulta idéntica dentro de la ventana y la olvida después", () => {
    const recent = new RecentSubmissions(1000)
    const fp = contactFingerprint(input)
    expect(recent.isDuplicate(fp, 0)).toBe(false)
    recent.remember(fp, 0)
    expect(recent.isDuplicate(fp, 500)).toBe(true)
    expect(recent.isDuplicate(fp, 1000)).toBe(false)
  })

  it("la huella no depende de mayúsculas del correo y no contiene el mensaje", () => {
    const fp = contactFingerprint(input)
    expect(contactFingerprint({ ...input, email: "JUGADOR@example.com" })).toBe(fp)
    expect(fp).toMatch(/^[0-9a-f]{64}$/)
  })
})
