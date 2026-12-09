/**
 * RF-104 — Reglas del formulario de contacto compartidas por el navegador y el servidor.
 * La validación se repite en el servidor (POST /api/contact): la del navegador es solo ayuda.
 */

export const CONTACT_REASONS = [
  { id: "general", label: "Consultas generales" },
  { id: "inscripcion", label: "Inscripción al torneo" },
  { id: "pagos", label: "Pagos y premios" },
  { id: "reglamento", label: "Reglamento del torneo" },
  { id: "tecnico", label: "Problemas técnicos" },
  { id: "reporte", label: "Reportar a un participante" },
  { id: "privacidad", label: "Privacidad y datos personales" },
  { id: "sugerencias", label: "Sugerencias" },
  { id: "otros", label: "Otros" },
] as const

export type ContactReasonId = (typeof CONTACT_REASONS)[number]["id"]

export const CONTACT_MESSAGE_MIN = 10
export const CONTACT_MESSAGE_MAX = 2000
/** Longitud máxima de una dirección de correo (RFC 5321). */
export const CONTACT_EMAIL_MAX = 254
/** Tamaño máximo del cuerpo JSON aceptado por el servidor (bytes). */
export const CONTACT_MAX_BODY_BYTES = 8 * 1024
/** Nombre del campo trampa (honeypot): invisible para personas, los bots suelen rellenarlo. */
export const CONTACT_HONEYPOT_FIELD = "website"

export type ContactField = "email" | "reason" | "message" | "privacy"

export interface ContactInput {
  email: string
  reason: ContactReasonId
  message: string
}

export type ContactValidation =
  | { ok: true; data: ContactInput }
  | { ok: false; errors: Partial<Record<ContactField, string>> }

/** Respuesta de la API. `status` es estable y lo usa la interfaz para elegir el mensaje. */
export type ContactApiStatus =
  | "sent"
  | "invalid"
  | "unavailable"
  | "rate_limited"
  | "duplicate"
  | "error"

export interface ContactApiResponse {
  status: ContactApiStatus
  errors?: Partial<Record<ContactField, string>>
  retryAfter?: number
}

/** GET /api/contact: solo indica si el envío está disponible (nunca la configuración). */
export interface ContactAvailability {
  enabled: boolean
}

// Formato práctico (no RFC completo): parte local y dominio sin espacios, sin CR/LF ni
// caracteres que permitan inyectar cabeceras o varias direcciones (",", ";", "<", ">").
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

export function isValidEmail(value: string): boolean {
  return value.length <= CONTACT_EMAIL_MAX && EMAIL_RE.test(value) && !value.includes("..")
}

export function isContactReason(value: unknown): value is ContactReasonId {
  return typeof value === "string" && CONTACT_REASONS.some((r) => r.id === value)
}

export function contactReasonLabel(id: ContactReasonId): string {
  return CONTACT_REASONS.find((r) => r.id === id)?.label ?? "Otros"
}

/** Normaliza saltos de línea y quita caracteres de control (salvo salto de línea y tabulación). */
export function normalizeMessage(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
}

/** Cantidad de caracteres visibles (cuenta emojis y acentos como uno). */
export function messageLength(value: string): number {
  return [...value].length
}

export function validateContactInput(raw: {
  email?: unknown
  reason?: unknown
  message?: unknown
  privacyAccepted?: unknown
}): ContactValidation {
  const errors: Partial<Record<ContactField, string>> = {}

  const email = typeof raw.email === "string" ? raw.email.trim() : ""
  if (!email) errors.email = "Ingresa tu correo electrónico."
  else if (!isValidEmail(email)) errors.email = "Ingresa un correo electrónico válido."

  if (!isContactReason(raw.reason)) errors.reason = "Selecciona el motivo de la consulta."

  const message = typeof raw.message === "string" ? normalizeMessage(raw.message) : ""
  const len = messageLength(message)
  if (len === 0) errors.message = "Escribe tu mensaje."
  else if (len < CONTACT_MESSAGE_MIN) errors.message = `El mensaje debe tener al menos ${CONTACT_MESSAGE_MIN} caracteres.`
  else if (len > CONTACT_MESSAGE_MAX) errors.message = `El mensaje puede tener como máximo ${CONTACT_MESSAGE_MAX.toLocaleString("es-CL")} caracteres.`

  if (raw.privacyAccepted !== true) errors.privacy = "Debes indicar que leíste la política de privacidad."

  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return { ok: true, data: { email, reason: raw.reason as ContactReasonId, message } }
}
