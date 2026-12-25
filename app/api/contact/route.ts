import { NextRequest, NextResponse } from "next/server"
import { checkRateLimit } from "@/lib/rateLimit"
import {
  buildContactEmail,
  CONTACT_RATE_LIMIT,
  contactFingerprint,
  contactSubmissions as recent,
  readContactConfig,
  sendWithResend,
  type SendResult,
} from "@/lib/contact/server"
import {
  CONTACT_HONEYPOT_FIELD,
  CONTACT_MAX_BODY_BYTES,
  validateContactInput,
  type ContactApiResponse,
  type ContactAvailability,
} from "@/lib/contact/shared"
import { isMockServerEnabled } from "@/mock/guard"
import { world } from "@/mock/server/store"

/**
 * RF-104 — POST /api/contact: envía una consulta a la organización por correo.
 *
 * - No usa la base de datos: el mensaje se reenvía y no se almacena.
 * - Deshabilitado (503) si CONTACT_ENABLED no es "true" o falta configuración.
 * - Modo simulación (`pnpm dev:mock`): el resultado lo define el panel; nunca se envía un correo.
 * - Rate limiting y anti-duplicados en memoria: por instancia del servidor (limitación documentada
 *   en docs/CONFIGURACION_CONTACTO.md).
 */

// La configuración (CONTACT_*) se lee en cada solicitud: nunca se pre-renderiza ni se cachea.
export const dynamic = "force-dynamic"

const NO_STORE = { "Cache-Control": "no-store" }

const MOCK_RATE_LIMIT = { limit: 30, windowMs: 10 * 60_000 }

function reply(status: number, body: ContactApiResponse, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } })
}

type Availability =
  | { mode: "mock"; enabled: boolean; send: () => Promise<SendResult>; rateLimited: boolean }
  | { mode: "real"; config: ReturnType<typeof readContactConfig> }

function availability(): Availability {
  if (isMockServerEnabled()) {
    const mode = world().state.contact.mode
    return {
      mode: "mock",
      enabled: mode !== "disabled",
      rateLimited: mode === "rate_limited",
      send: async () => (mode === "provider_error" ? "provider_error" : "sent"),
    }
  }
  return { mode: "real", config: readContactConfig() }
}

function isEnabled(a: Availability): boolean {
  return a.mode === "mock" ? a.enabled : a.config.enabled
}

export async function GET() {
  const body: ContactAvailability = { enabled: isEnabled(availability()) }
  return NextResponse.json(body, { headers: NO_STORE })
}

/** Rechaza envíos desde otros sitios (si el navegador informa el origen). */
function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin")
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.get("host")
  } catch {
    return false
  }
}

export async function POST(req: NextRequest) {
  const avail = availability()
  if (!isEnabled(avail)) return reply(503, { status: "unavailable" })

  if (!sameOrigin(req)) return reply(403, { status: "error" })

  const declared = Number(req.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > CONTACT_MAX_BODY_BYTES) {
    return reply(413, { status: "invalid" })
  }
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return reply(415, { status: "invalid" })
  }

  const limits = avail.mode === "mock" ? MOCK_RATE_LIMIT : CONTACT_RATE_LIMIT
  const rl = checkRateLimit(req, { bucketId: "contact", ...limits })
  if (!rl.allowed || (avail.mode === "mock" && avail.rateLimited)) {
    const retryAfter = rl.allowed ? 60 : rl.resetSeconds
    return reply(429, { status: "rate_limited", retryAfter }, { "Retry-After": String(retryAfter) })
  }

  let raw: unknown
  try {
    const text = await req.text()
    if (new TextEncoder().encode(text).length > CONTACT_MAX_BODY_BYTES) return reply(413, { status: "invalid" })
    raw = JSON.parse(text)
  } catch {
    return reply(400, { status: "invalid" })
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return reply(400, { status: "invalid" })
  const body = raw as Record<string, unknown>

  const validation = validateContactInput(body)
  if (!validation.ok) return reply(400, { status: "invalid", errors: validation.errors })

  // Honeypot: un bot rellenó el campo oculto. Se responde como enviado, sin enviar nada.
  const trap = body[CONTACT_HONEYPOT_FIELD]
  if (typeof trap === "string" && trap.trim() !== "") return reply(200, { status: "sent" })

  const fingerprint = contactFingerprint(validation.data)
  if (recent.isDuplicate(fingerprint)) return reply(409, { status: "duplicate" })
  // Se reserva antes de enviar: un doble clic simultáneo no genera dos correos.
  recent.remember(fingerprint)

  let result: SendResult
  if (avail.mode === "mock") {
    result = await avail.send()
  } else if (avail.config.enabled) {
    const email = buildContactEmail(validation.data, new Date())
    result = await sendWithResend(avail.config.config, email, `sologae-contact-${fingerprint.slice(0, 40)}`)
  } else {
    result = "provider_error"
  }

  // Resend ya había recibido esta consulta (otra instancia, o pasados los 10 minutos en memoria).
  if (result === "duplicate") return reply(409, { status: "duplicate" })
  if (result !== "sent") {
    recent.forget(fingerprint) // permite reintentar
    return reply(502, { status: "error" })
  }
  return reply(200, { status: "sent" })
}
