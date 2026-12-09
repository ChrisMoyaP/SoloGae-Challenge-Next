import { describe, it, expect } from "vitest"
import {
  CONTACT_MESSAGE_MAX,
  CONTACT_REASONS,
  contactReasonLabel,
  isContactReason,
  isValidEmail,
  messageLength,
  normalizeMessage,
  validateContactInput,
} from "./shared"

const valid = { email: "jugador@example.com", reason: "general", message: "Hola, tengo una duda.", privacyAccepted: true }

describe("RF-104 — validación del formulario de contacto", () => {
  it("acepta una consulta válida y normaliza el correo y el mensaje", () => {
    const r = validateContactInput({ ...valid, email: "  jugador@example.com ", message: "  Hola, tengo una duda.\r\n  " })
    expect(r).toEqual({ ok: true, data: { email: "jugador@example.com", reason: "general", message: "Hola, tengo una duda." } })
  })

  it("incluye exactamente los nueve motivos pedidos", () => {
    expect(CONTACT_REASONS.map((r) => r.label)).toEqual([
      "Consultas generales", "Inscripción al torneo", "Pagos y premios", "Reglamento del torneo", "Problemas técnicos",
      "Reportar a un participante", "Privacidad y datos personales", "Sugerencias", "Otros",
    ])
    expect(contactReasonLabel("privacidad")).toBe("Privacidad y datos personales")
  })

  it.each([
    ["", "Ingresa tu correo electrónico."],
    ["sin-arroba", "Ingresa un correo electrónico válido."],
    ["a@b", "Ingresa un correo electrónico válido."],
    ["a b@example.com", "Ingresa un correo electrónico válido."],
    ["a..b@example.com", "Ingresa un correo electrónico válido."],
  ])("rechaza el correo %j", (email, msg) => {
    const r = validateContactInput({ ...valid, email })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.email).toBe(msg)
  })

  it("rechaza correos con saltos de línea o varias direcciones (inyección de cabeceras)", () => {
    for (const email of ["a@example.com\r\nBcc: x@evil.com", "a@example.com\nCc:x@evil.com", "a@example.com,b@example.com", "x <a@example.com>"]) {
      expect(isValidEmail(email)).toBe(false)
      expect(validateContactInput({ ...valid, email }).ok).toBe(false)
    }
  })

  it("rechaza correos de más de 254 caracteres", () => {
    expect(isValidEmail(`${"a".repeat(64)}@${"b".repeat(186)}.com`)).toBe(false)
  })

  it("solo admite motivos de la lista cerrada", () => {
    expect(isContactReason("otros")).toBe(true)
    for (const reason of ["", "Otros", "admin", undefined, 3, ["general"]]) {
      const r = validateContactInput({ ...valid, reason })
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.errors.reason).toBeDefined()
    }
  })

  it("exige mensaje de 10 a 2.000 caracteres", () => {
    const empty = validateContactInput({ ...valid, message: "   " })
    expect(!empty.ok && empty.errors.message).toBe("Escribe tu mensaje.")
    const short = validateContactInput({ ...valid, message: "123456789" })
    expect(!short.ok && short.errors.message).toMatch(/al menos 10/)
    expect(validateContactInput({ ...valid, message: "1234567890" }).ok).toBe(true)
    expect(validateContactInput({ ...valid, message: "x".repeat(CONTACT_MESSAGE_MAX) }).ok).toBe(true)
    const long = validateContactInput({ ...valid, message: "x".repeat(CONTACT_MESSAGE_MAX + 1) })
    expect(!long.ok && long.errors.message).toMatch(/2\.000/)
  })

  it("cuenta emojis y acentos como un carácter", () => {
    expect(messageLength("ñandú😀")).toBe(6)
  })

  it("quita caracteres de control pero conserva saltos de línea", () => {
    expect(normalizeMessage("hola\u0000 mundo\r\nlínea\u0007")).toBe("hola mundo\nlínea")
  })

  it("exige aceptar la política de privacidad", () => {
    for (const privacyAccepted of [false, undefined, "true"]) {
      const r = validateContactInput({ ...valid, privacyAccepted })
      expect(!r.ok && r.errors.privacy).toBeTruthy()
    }
  })
})
