import { NextResponse } from "next/server"
import sql from "@/lib/db"
import { withServerCache } from "@/lib/serverCache"
import { chunk, normalizeTwitchLogin, orderStreams } from "@/lib/twitch/liveStreams"
import type { LiveStream, TwitchLiveResponse } from "@/types/TwitchLive"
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
 * Transmisiones en directo de los participantes (RF-73).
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

class TwitchNotConfiguredError extends Error {}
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
  twitch_username: string
}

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

async function loadLive(): Promise<LiveStream[]> {
  const rows = (await sql`
    SELECT alias, game_name, tag_line, twitch_username
    FROM participants
    WHERE active = true
      AND twitch_username IS NOT NULL
      AND twitch_username <> ''
      AND twitch_username <> 'RETIRADO'
  `) as unknown as ParticipantRow[]

  const byLogin = new Map<string, ParticipantRow>()
  for (const r of rows) {
    const login = normalizeTwitchLogin(r.twitch_username)
    if (login && !byLogin.has(login)) byLogin.set(login, r)
  }
  if (byLogin.size === 0) return []

  const live = (await fetchLiveStreams([...byLogin.keys()])).filter((s) => byLogin.has(s.user_login.toLowerCase()))
  const avatars = await fetchAvatars(live.map((s) => s.user_login.toLowerCase()))

  return orderStreams(
    live.map((s): LiveStream => {
      const login = s.user_login.toLowerCase()
      const p = byLogin.get(login)!
      return {
        username: login,
        alias: p.alias,
        gameName: p.game_name,
        tagLine: p.tag_line,
        thumbnailUrl: s.thumbnail_url.replace("{width}", "440").replace("{height}", "248"),
        title: (s.title ?? "").slice(0, 140),
        viewers: Number.isFinite(s.viewer_count) ? Number(s.viewer_count) : 0,
        startedAt: toSiteClock(s.started_at),
        avatarUrl: avatars.get(login) ?? null,
      }
    }),
  )
}

export async function GET() {
  const headers = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" }
  try {
    const streamers = await withServerCache("api:twitch:live:v2", LIVE_TTL_SECONDS, loadLive)
    const body: TwitchLiveResponse = { status: "ok", checkedAt: Date.now(), streamers }
    return NextResponse.json(body, { headers })
  } catch (err) {
    const unconfigured = err instanceof TwitchNotConfiguredError
    // Solo el tipo de error: nunca tokens, credenciales ni cadenas de conexión.
    if (!unconfigured) console.error("[twitch-live] No se pudo comprobar el estado de los streams:", err instanceof Error ? err.name : "Error")
    // RF-101: en DEMO se muestra igual el reproductor oficial de flyypy, sin afirmar que transmite.
    if (isDemoMode()) {
      const body: TwitchLiveResponse = { status: "unverified", checkedAt: Date.now(), streamers: [demoUnverifiedStream()] }
      return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } })
    }
    const body: TwitchLiveResponse = { status: unconfigured ? "unconfigured" : "error", checkedAt: Date.now(), streamers: [] }
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } })
  }
}
