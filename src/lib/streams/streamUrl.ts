/**
 * Ciclo 8 (RF-C8-02/03) — Enlace de streaming genérico: detección, validación y normalización.
 * Funciones puras (sin red), compartidas por el importador, la API de directos y la interfaz.
 *
 * - La plataforma se deduce del enlace (no hay columna de plataforma).
 * - Un usuario suelto ("usuario" o "@usuario") se interpreta como Twitch, por compatibilidad con la
 *   columna histórica `twitch_username`.
 * - El marcador administrativo "RETIRADO" nunca es un canal: los retiros se identifican con
 *   `competition_status = 'withdrawn'`.
 */

export type StreamPlatform = "twitch" | "kick" | "youtube"

export const STREAM_PLATFORMS: readonly StreamPlatform[] = ["twitch", "kick", "youtube"]

export const PLATFORM_LABEL: Record<StreamPlatform, string> = { twitch: "Twitch", kick: "Kick", youtube: "YouTube" }

export interface StreamChannel {
  platform: StreamPlatform
  /** Identificador del canal: login de Twitch, slug de Kick, "@handle" o id "UC…" de YouTube (minúsculas salvo el id UC). */
  channel: string
  /** Enlace canónico: https, dominio en minúsculas, sin parámetros, fragmentos ni barra final. */
  url: string
}

export type ParseResult = { ok: true; value: StreamChannel | null } | { ok: false; error: string }

const TWITCH_LOGIN_RE = /^[a-z0-9_]{4,25}$/
/** Slugs de Kick: letras, números, guion y guion bajo (formato observado en kick.com). */
const KICK_SLUG_RE = /^[a-z0-9][a-z0-9_-]{2,24}$/
const YT_HANDLE_RE = /^[a-z0-9._-]{3,30}$/
const YT_CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/
const NON_CHANNELS = new Set(["retirado"])

/** Rutas de Twitch y Kick que no son canales. */
const TWITCH_RESERVED = new Set(["directory", "videos", "p", "settings", "subscriptions", "inventory", "wallet", "downloads", "jobs", "search", "turbo", "login", "signup"])
const KICK_RESERVED = new Set(["categories", "browse", "following", "search", "video", "videos", "clips", "dashboard", "terms-of-service", "privacy-policy", "community-guidelines"])

const MAX_INPUT = 200

const ERRORS = {
  invalid: "Enlace de streaming no válido. Usa el enlace del canal de Twitch, Kick o YouTube (p. ej. https://www.twitch.tv/usuario).",
  domain: "Plataforma no admitida: solo se aceptan enlaces de Twitch, Kick o YouTube.",
  twitch: "Usuario de Twitch no válido: 4 a 25 caracteres (letras, números o guion bajo).",
  twitchPath: "El enlace de Twitch debe ser el del canal (https://www.twitch.tv/usuario), no un video o clip.",
  kick: "El enlace de Kick debe ser el del canal (https://kick.com/usuario).",
  youtube: "El enlace de YouTube debe ser el del canal: https://www.youtube.com/@usuario o https://www.youtube.com/channel/UC…",
  youtubeVideo: "El enlace de YouTube apunta a un video: usa el enlace del canal (https://www.youtube.com/@usuario).",
  youtubeLegacy: "Formato antiguo de YouTube (/c/ o /user/): usa el enlace con @usuario del canal.",
  retired: "\"RETIRADO\" no es un canal: el retiro se registra con el estado competitivo.",
} as const

function fail(error: string): ParseResult {
  return { ok: false, error }
}

function twitch(login: string): ParseResult {
  const l = login.toLowerCase()
  if (NON_CHANNELS.has(l)) return fail(ERRORS.retired)
  if (!TWITCH_LOGIN_RE.test(l) || TWITCH_RESERVED.has(l)) return fail(ERRORS.twitch)
  return { ok: true, value: { platform: "twitch", channel: l, url: `https://www.twitch.tv/${l}` } }
}

/** Interpreta lo que una persona escribió en el formulario o en el CSV. Vacío → sin canal (válido). */
export function parseStreamUrl(input: string | null | undefined): ParseResult {
  const raw = (input ?? "").trim()
  if (!raw) return { ok: true, value: null }
  if (raw.length > MAX_INPUT || /\s/.test(raw)) return fail(ERRORS.invalid)

  // Usuario suelto: compatibilidad con la columna histórica de Twitch.
  if (!raw.includes("/") && !raw.includes(".")) return twitch(raw.replace(/^@/, ""))

  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return fail(ERRORS.invalid)
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return fail(ERRORS.invalid)
  if (url.username || url.password || url.port) return fail(ERRORS.invalid)
  const host = url.hostname.toLowerCase()
  const segments = url.pathname.split("/").filter(Boolean).map((s) => decodeURIComponentSafe(s))
  if (segments.some((s) => s === null)) return fail(ERRORS.invalid)
  const parts = segments as string[]

  if (host === "twitch.tv" || host === "www.twitch.tv" || host === "m.twitch.tv") {
    if (parts.length !== 1) return fail(ERRORS.twitchPath)
    return twitch(parts[0])
  }

  if (host === "kick.com" || host === "www.kick.com") {
    if (parts.length !== 1) return fail(ERRORS.kick)
    const slug = parts[0].toLowerCase()
    if (NON_CHANNELS.has(slug)) return fail(ERRORS.retired)
    if (!KICK_SLUG_RE.test(slug) || KICK_RESERVED.has(slug)) return fail(ERRORS.kick)
    return { ok: true, value: { platform: "kick", channel: slug, url: `https://kick.com/${slug}` } }
  }

  if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") {
    if (url.pathname === "/watch" || parts[0] === "shorts" || parts[0] === "live" || parts[0] === "embed") return fail(ERRORS.youtubeVideo)
    if (parts[0] === "c" || parts[0] === "user") return fail(ERRORS.youtubeLegacy)
    const head = parts[0] ?? ""
    if (head.startsWith("@")) {
      // Se aceptan sufijos de pestaña del canal (/live, /streams, /videos, /featured) y se descartan.
      const tail = parts.slice(1)
      if (tail.length > 1 || (tail.length === 1 && !["live", "streams", "videos", "featured"].includes(tail[0].toLowerCase()))) return fail(ERRORS.youtube)
      const handle = head.slice(1).toLowerCase()
      if (!YT_HANDLE_RE.test(handle)) return fail(ERRORS.youtube)
      return { ok: true, value: { platform: "youtube", channel: `@${handle}`, url: `https://www.youtube.com/@${handle}` } }
    }
    if (head === "channel") {
      const id = parts[1] ?? ""
      if (parts.length !== 2 || !YT_CHANNEL_ID_RE.test(id)) return fail(ERRORS.youtube)
      return { ok: true, value: { platform: "youtube", channel: id, url: `https://www.youtube.com/channel/${id}` } }
    }
    return fail(ERRORS.youtube)
  }

  if (host === "youtu.be") return fail(ERRORS.youtubeVideo)
  return fail(ERRORS.domain)
}

function decodeURIComponentSafe(s: string): string | null {
  try {
    return decodeURIComponent(s)
  } catch {
    return null
  }
}

/**
 * Canal de un participante: el enlace genérico `stream_url` y, si no existe (migración pendiente o
 * datos anteriores al ciclo 8), el usuario de Twitch heredado. Valores inválidos → sin canal.
 */
export function resolveParticipantStream(streamUrl: string | null | undefined, twitchUsername: string | null | undefined): StreamChannel | null {
  const primary = parseStreamUrl(streamUrl)
  if (primary.ok && primary.value) return primary.value
  const legacy = (twitchUsername ?? "").trim()
  if (!legacy || legacy.includes("/")) return null
  const fallback = parseStreamUrl(legacy)
  return fallback.ok ? fallback.value : null
}

/** Clave única de una transmisión en la interfaz (la misma persona no puede repetirse entre plataformas). */
export function streamKey(platform: StreamPlatform, channel: string): string {
  return `${platform}:${channel}`
}
