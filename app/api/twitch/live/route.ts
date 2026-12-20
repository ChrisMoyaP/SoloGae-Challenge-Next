import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { withServerCache } from "@/lib/serverCache"
import { chunk, orderStreams } from "@/lib/twitch/liveStreams"
import type { LiveStream, PlatformCheckStatus, StreamPlatform, TwitchLiveResponse } from "@/types/TwitchLive"
import { resolveParticipantStream, streamKey } from "@/lib/streams/streamUrl"
import { StreamPlatformNotConfiguredError, fetchKickLive } from "@/lib/streams/kick"
import { fetchYouTubeLive } from "@/lib/streams/youtube"
import { isDemoMode } from "@/mock/guard"
import { demoUnverifiedStream } from "@/mock/demo"
import { realNow } from "@/mock/clock"

/**
 * RF-101: en DEMO el reloj muestra un día del torneo ficticio; la hora de inicio real del stream
 * se traslada a ese reloj para que "En directo hace" sea correcto. Fuera de la DEMO no cambia.
 */
function toSiteClock(iso: string | undefined): string | null {
  if (!iso) return null
  if (!isDemoMode()) return iso
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? new Date(ms + (Date.now() - realNow())).toISOString() : null
}

/**
 * Transmisiones en directo de los participantes (RF-73; Ciclo 8: Twitch, Kick y YouTube).
 * - El canal sale de `stream_url` (o del `twitch_username` heredado); la plataforma, del enlace.
 * - Retirados (`competition_status = 'withdrawn'`) excluidos; el marcador 'RETIRADO' no es un canal.
 * - Cada plataforma se consulta por separado y en lotes, con su propia caché: el fallo de una no
 *   oculta las transmisiones de las otras (estado por plataforma en `platforms`).
 * - Una consulta por lote de hasta 100 canales (Helix), no una por participante.
 * - Caché de servidor de 60 s compartida por todos los visitantes (el cliente consulta cada ~90 s).
 * - Distingue "nadie en directo" (status "ok", lista vacía) de "no se pudo comprobar"
 *   (status "error") y de "Twitch no configurado" (status "unconfigured").
 * - Los errores no se guardan en caché para reintentar en la siguiente consulta.
 */
const HELIX = "https://api.twitch.tv/helix"
const BATCH = 100
const LIVE_TTL_SECONDS = 60
const AVATAR_TTL_SECONDS = 6 * 60 * 60

let cachedToken = ""
let tokenExpiry = 0

class TwitchNotConfiguredError extends StreamPlatformNotConfiguredError {}
class TwitchUnauthorizedError extends Error {}

async function getTwitchToken(): Promise<string> {
  const now = Date.now()
  if (cachedToken && now < tokenExpiry) return cachedToken

  const clientId = process.env.TWITCH_CLIENT_ID
  const clientSecret = process.env.TWITCH_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new TwitchNotConfiguredError("Twitch no configurado")

  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    // Credenciales en el cuerpo (no en la URL) para que no queden en logs de URLs.
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" }),
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`Twitch OAuth ${res.status}`)

  const data = (await res.json()) as { access_token: string; expires_in: number }
  cachedToken = data.access_token
  tokenExpiry = now + (data.expires_in - 60) * 1000
  return cachedToken
}

/** GET a Helix con el token de aplicación; ante 401 renueva el token una sola vez. */
async function helix<T>(path: string, params: URLSearchParams, retry = true): Promise<T> {
  const token = await getTwitchToken()
  const res = await fetch(`${HELIX}/${path}?${params.toString()}`, {
    headers: { "Client-ID": process.env.TWITCH_CLIENT_ID ?? "", Authorization: `Bearer ${token}` },
    cache: "no-store",
  })
  if (res.status === 401 && retry) {
    cachedToken = ""
    tokenExpiry = 0
    return helix<T>(path, params, false)
  }
  if (res.status === 401) throw new TwitchUnauthorizedError("Twitch 401")
  if (!res.ok) throw new Error(`Twitch Helix ${res.status}`)
  return (await res.json()) as T
}

interface ParticipantRow {
  alias: string
  game_name: string | null
  tag_line: string | null
  twitch_username: string | null
  stream_url?: string | null
}

const KICK_TTL_SECONDS = 60
/** YouTube: caché más larga para cuidar la cuota diaria de la API (ver src/lib/streams/youtube.ts). */
const YOUTUBE_TTL_SECONDS = 120

interface HelixStream {
  user_login: string
  title?: string
  viewer_count?: number
  started_at?: string
  thumbnail_url: string
}

interface HelixUser {
  login: string
  profile_image_url?: string
}

async function fetchLiveStreams(logins: string[]): Promise<HelixStream[]> {
  const batches = await Promise.all(
    chunk(logins, BATCH).map((group) => {
      const params = new URLSearchParams({ first: String(BATCH) })
      for (const login of group) params.append("user_login", login)
      return helix<{ data: HelixStream[] }>("streams", params)
    }),
  )
  return batches.flatMap((b) => b.data ?? [])
}

/** Avatares solo de quienes están en directo; caché larga (cambian poco). Si fallan, se omiten. */
async function fetchAvatars(logins: string[]): Promise<Map<string, string>> {
  if (logins.length === 0) return new Map()
  const sorted = [...logins].sort()
  try {
    const entries = await withServerCache(`api:twitch:avatars:${sorted.join(",")}`, AVATAR_TTL_SECONDS, async () => {
      const batches = await Promise.all(
        chunk(sorted, BATCH).map((group) => {
          const params = new URLSearchParams()
          for (const login of group) params.append("login", login)
          return helix<{ data: HelixUser[] }>("users", params)
        }),
      )
      return batches.flatMap((b) => b.data ?? []).map((u) => [u.login.toLowerCase(), u.profile_image_url ?? ""] as const)
    })
    return new Map(entries.filter(([, url]) => url.startsWith("https://")))
  } catch {
    return new Map()
  }
}

/**
 * Participantes visibles y no retirados. `to_jsonb(...) ->> 'col'` devuelve NULL si la columna aún no
 * existe (migraciones pendientes), igual que en el resto del proyecto.
 */
async function loadParticipants(): Promise<ParticipantRow[]> {
  const rows = (await sql`
    SELECT alias, game_name, tag_line, twitch_username, to_jsonb(participants) ->> 'stream_url' AS stream_url, to_jsonb(participants) ->> 'competition_status' AS competition_status
    FROM participants
    WHERE active = true
  `) as unknown as (ParticipantRow & { competition_status: string | null })[]
  return rows.filter((r) => r.competition_status !== "withdrawn")
}

type ByChannel = Map<string, ParticipantRow>

function baseStream(platform: StreamPlatform, channel: string, p: ParticipantRow, channelUrl: string) {
  return {
    key: streamKey(platform, channel),
    platform,
    username: channel,
    channelUrl,
    alias: p.alias,
    gameName: p.game_name,
    tagLine: p.tag_line,
  }
}

async function twitchStreams(byLogin: ByChannel): Promise<LiveStream[]> {
  if (byLogin.size === 0) return []
  return withServerCache(`api:twitch:live:v3:${[...byLogin.keys()].sort().join(",")}`, LIVE_TTL_SECONDS, async () => {
    const live = (await fetchLiveStreams([...byLogin.keys()])).filter((s) => byLogin.has(s.user_login.toLowerCase()))
    const avatars = await fetchAvatars(live.map((s) => s.user_login.toLowerCase()))
    return live.map((s): LiveStream => {
      const login = s.user_login.toLowerCase()
      return {
        ...baseStream("twitch", login, byLogin.get(login)!, `https://www.twitch.tv/${login}`),
        videoId: null,
        thumbnailUrl: s.thumbnail_url.replace("{width}", "440").replace("{height}", "248"),
        title: (s.title ?? "").slice(0, 140),
        viewers: Number.isFinite(s.viewer_count) ? Number(s.viewer_count) : 0,
        startedAt: toSiteClock(s.started_at),
        avatarUrl: avatars.get(login) ?? null,
      }
    })
  })
}

async function kickStreams(bySlug: ByChannel): Promise<LiveStream[]> {
  if (bySlug.size === 0) return []
  return withServerCache(`api:kick:live:${[...bySlug.keys()].sort().join(",")}`, KICK_TTL_SECONDS, async () =>
    (await fetchKickLive([...bySlug.keys()])).map((k): LiveStream => ({
      ...baseStream("kick", k.slug, bySlug.get(k.slug)!, `https://kick.com/${k.slug}`),
      videoId: null,
      thumbnailUrl: k.thumbnailUrl,
      title: k.title,
      viewers: k.viewers,
      startedAt: toSiteClock(k.startedAt ?? undefined),
      avatarUrl: k.avatarUrl,
    })),
  )
}

async function youtubeStreams(byChannel: ByChannel): Promise<LiveStream[]> {
  if (byChannel.size === 0) return []
  return withServerCache(`api:youtube:live:${[...byChannel.keys()].sort().join(",")}`, YOUTUBE_TTL_SECONDS, async () =>
    (await fetchYouTubeLive([...byChannel.keys()])).map((y): LiveStream => {
      const url = y.channel.startsWith("@") ? `https://www.youtube.com/${y.channel}` : `https://www.youtube.com/channel/${y.channel}`
      return {
        ...baseStream("youtube", y.channel, byChannel.get(y.channel)!, url),
        videoId: y.videoId,
        thumbnailUrl: y.thumbnailUrl,
        title: y.title,
        viewers: y.viewers,
        startedAt: toSiteClock(y.startedAt ?? undefined),
        avatarUrl: y.avatarUrl,
      }
    }),
  )
}

const FETCHERS: Record<StreamPlatform, (m: ByChannel) => Promise<LiveStream[]>> = {
  twitch: twitchStreams,
  kick: kickStreams,
  youtube: youtubeStreams,
}

interface LiveResult {
  streamers: LiveStream[]
  platforms: Partial<Record<StreamPlatform, PlatformCheckStatus>>
}

async function loadLive(): Promise<LiveResult> {
  const groups: Record<StreamPlatform, ByChannel> = { twitch: new Map(), kick: new Map(), youtube: new Map() }
  for (const r of await loadParticipants()) {
    const ch = resolveParticipantStream(r.stream_url, r.twitch_username)
    if (ch && !groups[ch.platform].has(ch.channel)) groups[ch.platform].set(ch.channel, r)
  }
  const used = (Object.keys(groups) as StreamPlatform[]).filter((p) => groups[p].size > 0)
  const settled = await Promise.allSettled(used.map((p) => FETCHERS[p](groups[p])))
  const platforms: LiveResult["platforms"] = {}
  const streamers: LiveStream[] = []
  settled.forEach((r, i) => {
    const p = used[i]
    if (r.status === "fulfilled") {
      platforms[p] = "ok"
      streamers.push(...r.value)
    } else {
      const unconfigured = r.reason instanceof StreamPlatformNotConfiguredError
      platforms[p] = unconfigured ? "unconfigured" : "error"
      // Solo el tipo de error: nunca tokens, claves ni URLs.
      if (!unconfigured) console.error(`[streams-live] No se pudo comprobar ${p}:`, r.reason instanceof Error ? r.reason.name : "Error")
    }
  })
  return { streamers: orderStreams(streamers), platforms }
}

/** Estado global (compatible con RF-73): error/unconfigured solo si ninguna plataforma respondió. */
function overallStatus(platforms: LiveResult["platforms"]): "ok" | "error" | "unconfigured" {
  const values = Object.values(platforms)
  if (values.length === 0 || values.includes("ok")) return "ok"
  return values.includes("error") ? "error" : "unconfigured"
}

export async function GET() {
  const headers = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" }
  try {
    const { streamers, platforms } = await loadLive()
    const status = overallStatus(platforms)
    if (status !== "ok" && isDemoMode()) {
      // RF-101: en DEMO se muestra igual el reproductor oficial de flyypy, sin afirmar que transmite.
      const body: TwitchLiveResponse = { status: "unverified", checkedAt: Date.now(), streamers: [demoUnverifiedStream()], platforms }
      return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } })
    }
    const body: TwitchLiveResponse = { status, checkedAt: Date.now(), streamers, platforms }
    return NextResponse.json(body, { headers: status === "ok" && !Object.values(platforms).includes("error") ? headers : { "Cache-Control": "no-store" } })
  } catch (err) {
    console.error("[streams-live] No se pudo leer los participantes:", err instanceof Error ? err.name : "Error")
    if (isDemoMode()) {
      const body: TwitchLiveResponse = { status: "unverified", checkedAt: Date.now(), streamers: [demoUnverifiedStream()] }
      return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } })
    }
    const body: TwitchLiveResponse = { status: "error", checkedAt: Date.now(), streamers: [] }
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } })
  }
}
