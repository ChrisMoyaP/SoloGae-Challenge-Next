import type { LiveStream } from "@/types/TwitchLive"
import type { StreamPlatform } from "@/lib/streams/streamUrl"

/**
 * RF-73 — Utilidades puras de la sección de transmisiones (sin dependencias de red).
 */

/** Logins válidos de Twitch: 4–25 caracteres alfanuméricos o guion bajo. */
const TWITCH_LOGIN_RE = /^[a-zA-Z0-9_]{4,25}$/

/** Valores que no son canales reales (p. ej. marcador administrativo de retiro). */
const NON_CHANNEL_MARKERS = new Set(["retirado"])

export function normalizeTwitchLogin(value: string | null | undefined): string | null {
  const v = (value ?? "").trim().toLowerCase()
  if (!TWITCH_LOGIN_RE.test(v) || NON_CHANNEL_MARKERS.has(v)) return null
  return v
}

/** Divide en lotes (Helix acepta hasta 100 logins por solicitud). */
export function chunk<T>(items: T[], size: number): T[][] {
  if (size < 1) throw new Error("Tamaño de lote inválido")
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Orden estable: más espectadores primero (sin dato = 0), luego alias. Mezcla todas las plataformas. */
export function orderStreams(list: LiveStream[]): LiveStream[] {
  return [...list].sort((a, b) => (b.viewers ?? 0) - (a.viewers ?? 0) || a.alias.localeCompare(b.alias, "es"))
}

/**
 * Stream a mostrar: el elegido si sigue en directo; si no, el primero de la lista.
 * Así, cuando el seleccionado termina su transmisión, el reproductor pasa al siguiente.
 */
export function resolveSelectedStream(list: LiveStream[], selected: string | null): LiveStream | null {
  if (list.length === 0) return null
  return list.find((s) => s.key === selected) ?? list[0]
}

/** Dominios `parent` exigidos por el reproductor embebido de Twitch (sin duplicados ni vacíos). */
export function twitchParentDomains(currentHost: string, extra: string | undefined): string[] {
  const hosts = [currentHost, ...(extra ?? "").split(",")]
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[a-z0-9.-]+$/.test(h))
  return [...new Set(hosts)]
}

/** URL del reproductor oficial de Twitch: silenciado y con reproducción automática. */
/**
 * URL del reproductor embebido. En el modo simulación (RF-87) es un reproductor local de prueba;
 * en cualquier otro caso, el reproductor oficial de Twitch (sin cambios).
 */
export function streamEmbedUrl(channel: string, parents: string[], platform: StreamPlatform = "twitch", videoId: string | null = null): string {
  // Condición literal (no importada): el compilador la reduce a `false` en producción y elimina la rama.
  if (process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_SOLOGAE_MOCK === "1") {
    return `/api/mock/player?channel=${encodeURIComponent(channel)}&platform=${platform}`
  }
  if (platform === "kick") return buildKickEmbedUrl(channel)
  if (platform === "youtube") return videoId ? buildYouTubeEmbedUrl(videoId) : ""
  return buildTwitchEmbedUrl(channel, parents)
}

/** Ciclo 8 — URL del reproductor de una transmisión (cualquier plataforma). Vacía si no se puede embeber. */
export function embedUrlFor(stream: Pick<LiveStream, "platform" | "username" | "videoId">, parents: string[]): string {
  return streamEmbedUrl(stream.username, parents, stream.platform, stream.videoId)
}

/** Reproductor oficial de Kick (player.kick.com), silenciado y con reproducción automática. */
export function buildKickEmbedUrl(slug: string): string {
  return `https://player.kick.com/${encodeURIComponent(slug)}?muted=true&autoplay=true`
}

/**
 * Reproductor oficial de YouTube (IFrame Player), silenciado. `enablejsapi=1` permite controlar el
 * audio con la API oficial del reproductor (mensajes postMessage `mute`/`unMute`).
 */
export function buildYouTubeEmbedUrl(videoId: string): string {
  const params = new URLSearchParams({ autoplay: "1", mute: "1", playsinline: "1", enablejsapi: "1", rel: "0" })
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`
}

export function buildTwitchEmbedUrl(channel: string, parents: string[]): string {
  const params = new URLSearchParams({ channel, muted: "true", autoplay: "true" })
  for (const p of parents) params.append("parent", p)
  return `https://player.twitch.tv/?${params.toString()}`
}

export function formatViewers(n: number | null): string {
  if (n === null || !Number.isFinite(n) || n < 0) return "0"
  return n >= 1000 ? `${(n / 1000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} mil` : String(Math.round(n))
}

/** "hace 2 h 5 min" desde el inicio de la transmisión. */
export function formatLiveDuration(startedAt: string | null, nowMs: number): string | null {
  const start = startedAt ? Date.parse(startedAt) : NaN
  if (!Number.isFinite(start) || start > nowMs) return null
  const mins = Math.floor((nowMs - start) / 60_000)
  if (mins < 60) return `${Math.max(1, mins)} min`
  const h = Math.floor(mins / 60)
  if (h >= 24) {
    const d = Math.floor(h / 24)
    return h % 24 === 0 ? `${d} d` : `${d} d ${h % 24} h`
  }
  const m = mins % 60
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}
