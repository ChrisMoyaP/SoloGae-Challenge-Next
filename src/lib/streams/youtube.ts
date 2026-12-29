import { withServerCache } from "@/lib/serverCache"
import { StreamPlatformNotConfiguredError } from "@/lib/streams/kick"

/**
 * Ciclo 8 (RF-MS-09) — Adaptador de YouTube con YouTube Data API v3 (clave de API, solo servidor).
 *
 * Cuota (10.000 unidades/día por proyecto): NO se usa `search.list` (100 unidades por llamada).
 * 1. `channels.list` (forHandle o id, 1 unidad) → lista de subidas del canal. Caché de 24 h.
 * 2. `playlistItems.list` (1 unidad por canal) → últimos 5 videos (un directo aparece en las subidas).
 * 3. `videos.list` (1 unidad por cada 50 videos) → `liveBroadcastContent = "live"` y espectadores.
 * Con 3 canales y caché de 120 s: ~720 consultas/día × 4 unidades ≈ 2.900 unidades/día.
 * Credencial: YOUTUBE_API_KEY. Sin ella la plataforma queda "unconfigured".
 * Si la cuota se agota, las consultas se suspenden 1 h (ver YOUTUBE_BACKOFF_MS).
 */

const API = "https://www.googleapis.com/youtube/v3"
const UPLOADS_TTL_SECONDS = 24 * 60 * 60
const RECENT_ITEMS = 5

export interface YouTubeLive {
  /** Canal tal como se registró ("@handle" o id "UC…"). */
  channel: string
  videoId: string
  title: string
  viewers: number | null
  startedAt: string | null
  thumbnailUrl: string
  avatarUrl: string | null
}

function apiKey(): string {
  const key = process.env.YOUTUBE_API_KEY
  if (!key) throw new StreamPlatformNotConfiguredError("YouTube no configurado")
  return key
}

/**
 * Protección de cuota: si YouTube responde cuota agotada (403 quotaExceeded/dailyLimitExceeded), límite
 * de solicitudes (429/rateLimitExceeded) o un error del servidor, se suspenden las consultas a YouTube
 * durante un tiempo en esta instancia, en vez de reintentar en cada sondeo. Mientras tanto la
 * plataforma figura como "error" y Twitch y Kick siguen funcionando (fallos aislados por plataforma).
 */
/**
 * Ciclo 9 — Caché de directos de YouTube según la cantidad de canales: cada consulta cuesta
 * (canales + 1) unidades (playlistItems por canal + videos.list). Con 120 s fijos, 30 canales
 * gastarían 31 × 720 ≈ 22.300 unidades/día (> 10.000). El TTL crece para no pasar de
 * YOUTUBE_DAILY_BUDGET por instancia (margen para 1–2 instancias de Vercel y la caché de 24 h).
 */
export const YOUTUBE_DAILY_BUDGET = 4_000
export const YOUTUBE_MIN_TTL_SECONDS = 120
export function youtubeLiveTtlSeconds(channels: number): number {
  const unitsPerPoll = Math.max(0, channels) + 1
  return Math.max(YOUTUBE_MIN_TTL_SECONDS, Math.ceil((unitsPerPoll * 86_400) / YOUTUBE_DAILY_BUDGET))
}

export const YOUTUBE_BACKOFF_MS = { quota: 60 * 60_000, rateLimit: 5 * 60_000, server: 2 * 60_000 } as const
let blockedUntil = 0

export class YouTubeUnavailableError extends Error {}

/** Solo pruebas: reinicia la suspensión de consultas. */
export function resetYouTubeBackoff() {
  blockedUntil = 0
}

async function ytGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = apiKey()
  if (Date.now() < blockedUntil) throw new YouTubeUnavailableError("YouTube API en pausa (cuota o límite de solicitudes)")
  const qs = new URLSearchParams({ ...params, key })
  const res = await fetch(`${API}/${path}?${qs.toString()}`, { cache: "no-store" })
  // El mensaje nunca incluye la URL (contiene la clave).
  if (!res.ok) {
    let reason = ""
    try {
      const body = (await res.json()) as { error?: { errors?: { reason?: string }[] } }
      reason = body.error?.errors?.[0]?.reason ?? ""
    } catch {
      // cuerpo no JSON: se usa solo el código HTTP
    }
    if (/quotaExceeded|dailyLimitExceeded/.test(reason)) blockedUntil = Date.now() + YOUTUBE_BACKOFF_MS.quota
    else if (res.status === 429 || /rateLimitExceeded/i.test(reason)) blockedUntil = Date.now() + YOUTUBE_BACKOFF_MS.rateLimit
    else if (res.status >= 500) blockedUntil = Date.now() + YOUTUBE_BACKOFF_MS.server
    throw new YouTubeUnavailableError(`YouTube API ${res.status}${reason ? ` (${reason})` : ""}`)
  }
  return (await res.json()) as T
}

interface ChannelInfo {
  uploads: string
  avatarUrl: string | null
}

async function channelInfo(channel: string): Promise<ChannelInfo | null> {
  return withServerCache(`api:youtube:channel:${channel}`, UPLOADS_TTL_SECONDS, async () => {
    const by: Record<string, string> = channel.startsWith("@") ? { forHandle: channel } : { id: channel }
    const res = await ytGet<{ items?: { contentDetails?: { relatedPlaylists?: { uploads?: string } }; snippet?: { thumbnails?: { default?: { url?: string } } } }[] }>(
      "channels",
      { part: "contentDetails,snippet", ...by },
    )
    const item = res.items?.[0]
    const uploads = item?.contentDetails?.relatedPlaylists?.uploads
    if (!uploads) return null
    const avatar = item?.snippet?.thumbnails?.default?.url
    return { uploads, avatarUrl: avatar?.startsWith("https://") ? avatar : null }
  })
}

interface VideoItem {
  id: string
  snippet?: { title?: string; liveBroadcastContent?: string; thumbnails?: { medium?: { url?: string } } }
  liveStreamingDetails?: { concurrentViewers?: string; actualStartTime?: string; actualEndTime?: string }
}

/** Canales de YouTube en directo. Un canal que no se puede resolver se omite; un fallo de la API lanza. */
export async function fetchYouTubeLive(channels: string[]): Promise<YouTubeLive[]> {
  if (channels.length === 0) return []
  apiKey()
  const infos = await Promise.all(channels.map(async (c) => ({ channel: c, info: await channelInfo(c) })))
  const recent = await Promise.all(
    infos
      .filter((x): x is { channel: string; info: ChannelInfo } => x.info !== null)
      .map(async ({ channel, info }) => {
        const res = await ytGet<{ items?: { contentDetails?: { videoId?: string } }[] }>("playlistItems", {
          part: "contentDetails", playlistId: info.uploads, maxResults: String(RECENT_ITEMS),
        })
        return (res.items ?? []).map((i) => i.contentDetails?.videoId).filter((v): v is string => !!v).map((videoId) => ({ channel, info, videoId }))
      }),
  )
  const candidates = recent.flat()
  if (candidates.length === 0) return []

  const videos: VideoItem[] = []
  for (let i = 0; i < candidates.length; i += 50) {
    const ids = candidates.slice(i, i + 50).map((c) => c.videoId).join(",")
    const res = await ytGet<{ items?: VideoItem[] }>("videos", { part: "snippet,liveStreamingDetails", id: ids })
    videos.push(...(res.items ?? []))
  }

  const out: YouTubeLive[] = []
  const seen = new Set<string>()
  for (const c of candidates) {
    if (seen.has(c.channel)) continue
    const v = videos.find((x) => x.id === c.videoId)
    if (!v || v.snippet?.liveBroadcastContent !== "live" || v.liveStreamingDetails?.actualEndTime) continue
    seen.add(c.channel)
    const viewers = Number(v.liveStreamingDetails?.concurrentViewers)
    const start = v.liveStreamingDetails?.actualStartTime
    const thumb = v.snippet?.thumbnails?.medium?.url
    out.push({
      channel: c.channel,
      videoId: v.id,
      title: (v.snippet?.title ?? "").slice(0, 140),
      viewers: Number.isFinite(viewers) ? viewers : null,
      startedAt: start && Number.isFinite(Date.parse(start)) ? new Date(start).toISOString() : null,
      thumbnailUrl: thumb?.startsWith("https://") ? thumb : "",
      avatarUrl: c.info.avatarUrl,
    })
  }
  return out
}
