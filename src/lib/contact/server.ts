import { createHash } from "node:crypto"
import { formatEventLongDateTime } from "@/constants/events"
import { contactReasonLabel, isValidEmail, type ContactInput } from "./shared"

/**
 * RF-104 — Envío de consultas por correo (solo servidor).
 *
 * Variables (nunca NEXT_PUBLIC_*, nunca en el código):
 *   CONTACT_ENABLED=true|false   habilita el envío
 *   CONTACT_TO_EMAIL             correo que recibe las consultas
 *   CONTACT_FROM_EMAIL           remitente verificado en el proveedor
 *   RESEND_API_KEY               credencial privada de Resend
 * Si falta cualquiera o CONTACT_ENABLED no es "true", el formulario queda deshabilitado.
 */

export interface ContactConfig {
  to: string
  from: string
  apiKey: string
}

export type ContactConfigResult =
  | { enabled: true; config: ContactConfig }
  | { enabled: false; reason: "disabled" | "missing_config" }

/** Admite "correo@dominio" o "Nombre <correo@dominio>" como remitente (formato aceptado por Resend). */
function parseSender(value: string): boolean {
  const m = /^([^<>\r\n"]{1,64})\s<([^<>\s]+)>$/.exec(value)
  return m ? isValidEmail(m[2]) : isValidEmail(value)
}

export function readContactConfig(env: Record<string, string | undefined> = process.env): ContactConfigResult {
  if (env.CONTACT_ENABLED?.trim().toLowerCase() !== "true") return { enabled: false, reason: "disabled" }
  const to = env.CONTACT_TO_EMAIL?.trim() ?? ""
  const from = env.CONTACT_FROM_EMAIL?.trim() ?? ""
  const apiKey = env.RESEND_API_KEY?.trim() ?? ""
  if (!to || !from || !apiKey || !isValidEmail(to) || !parseSender(from) || /[\r\n]/.test(apiKey)) {
    return { enabled: false, reason: "missing_config" }
  }
  return { enabled: true, config: { to, from, apiKey } }
}

export interface ContactEmail {
  subject: string
  text: string
  replyTo: string
}

/** Quita saltos de línea y controles de un valor que va en una cabecera (asunto, Reply-To). */
export function headerSafe(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001F\u007F]+/g, " ").trim()
}

/** Correo en texto plano: el contenido del usuario nunca se interpreta como HTML. */
export function buildContactEmail(input: ContactInput, receivedAt: Date): ContactEmail {
  const reason = contactReasonLabel(input.reason)
  return {
    subject: headerSafe(`[SoloGae] Nueva consulta — ${reason}`),
    replyTo: headerSafe(input.email),
    text: [
      "Nueva consulta recibida desde el formulario de contacto de SoloGae.",
      "",
      `Correo: ${input.email}`,
      `Motivo: ${reason}`,
      `Recibida: ${formatEventLongDateTime(receivedAt)} (hora de Chile)`,
      "",
      "Mensaje:",
      input.message,
      "",
      "—",
      "Responde a este correo para contestar directamente a quien escribió.",
    ].join("\n"),
  }
}

/** `duplicate`: Resend ya procesó un envío con la misma clave de idempotencia (últimas 24 h). */
export type SendResult = "sent" | "duplicate" | "provider_error"

const RESEND_ENDPOINT = "https://api.resend.com/emails"
const SEND_TIMEOUT_MS = 10_000

/**
 * Envía el correo con la API HTTPS de Resend (sin SDK: evita una dependencia nueva).
 * Solo se considera enviado si Resend responde 2xx con un id. Nunca se registra el contenido,
 * el correo del usuario ni la clave: solo el código de estado.
 */
export async function sendWithResend(
  config: ContactConfig,
  email: ContactEmail,
  idempotencyKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  try {
    const res = await fetchImpl(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from: config.from,
        to: [config.to],
        reply_to: email.replyTo,
        subject: email.subject,
        text: email.text,
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      cache: "no-store",
    })
    if (!res.ok) {
      // La hora del cuerpo cambia en cada intento: un reenvío idéntico llega con la misma clave y otro
      // contenido. Los demás 409 (p. ej. envío simultáneo en curso) siguen siendo errores reintentables.
      if (res.status === 409) {
        const body = (await res.json().catch(() => null)) as { name?: unknown } | null
        if (body?.name === "invalid_idempotent_request") return "duplicate"
      }
      console.error("[contact] El proveedor de correo rechazó el envío. Estado:", res.status)
      return "provider_error"
    }
    const data = (await res.json().catch(() => null)) as { id?: unknown } | null
    if (!data || typeof data.id !== "string" || !data.id) {
      console.error("[contact] Respuesta inesperada del proveedor de correo.")
      return "provider_error"
    }
    return "sent"
  } catch (err) {
    console.error("[contact] No se pudo contactar al proveedor de correo:", err instanceof Error ? err.name : "Error")
    return "provider_error"
  }
}

/** Huella de una consulta (para detectar reenvíos idénticos). No guarda el contenido. */
export function contactFingerprint(input: ContactInput): string {
  return createHash("sha256")
    .update(`${input.email.toLowerCase()}\n${input.reason}\n${input.message}`)
    .digest("hex")
}

/** Ventana durante la que un envío idéntico se considera duplicado. */
export const DUPLICATE_WINDOW_MS = 10 * 60_000
const MAX_FINGERPRINTS = 500

/**
 * Registro en memoria de envíos recientes (por instancia del servidor). Bajo Vercel cada
 * instancia tiene su propio registro: es una protección "best effort", no una garantía.
 */
export class RecentSubmissions {
  private readonly seen = new Map<string, number>()

  constructor(private readonly windowMs = DUPLICATE_WINDOW_MS) {}

  isDuplicate(fingerprint: string, now = Date.now()): boolean {
    this.prune(now)
    return this.seen.has(fingerprint)
  }

  remember(fingerprint: string, now = Date.now()): void {
    this.prune(now)
    if (this.seen.size >= MAX_FINGERPRINTS) {
      const oldest = this.seen.keys().next().value
      if (oldest !== undefined) this.seen.delete(oldest)
    }
    this.seen.set(fingerprint, now)
  }

  forget(fingerprint: string): void {
    this.seen.delete(fingerprint)
  }

  clear(): void {
    this.seen.clear()
  }

  private prune(now: number) {
    for (const [key, at] of this.seen) {
      if (now - at >= this.windowMs) this.seen.delete(key)
      else break // orden de inserción = orden temporal
    }
  }
}

/** Límite propio del formulario por IP (además del general de /api/* en middleware.ts). */
export const CONTACT_RATE_LIMIT = { limit: 5, windowMs: 10 * 60_000 }

/** Registro compartido por la ruta POST /api/contact (una instancia por proceso). */
export const contactSubmissions = new RecentSubmissions()
