/**
 * Ciclo 8 (RF-MS-09) — Adaptador de Kick con la API pública oficial (https://docs.kick.com).
 * - Token de aplicación (OAuth 2.1 client_credentials en id.kick.com), solo en el servidor.
 * - Una consulta por lote de hasta 50 canales (`GET /public/v1/channels?slug=…`), no una por participante.
 * - Avatares: `GET /public/v1/users?id=…` (opcional; si falla se omiten).
 * Credenciales: KICK_CLIENT_ID y KICK_CLIENT_SECRET. Sin ellas la plataforma queda "unconfigured".
 */

export class StreamPlatformNotConfiguredError extends Error {}

const TOKEN_URL = "https://id.kick.com/oauth/token"
const API = "https://api.kick.com/public/v1"
export const KICK_BATCH = 50

let cachedToken = ""
let tokenExpiry = 0

async function kickToken(): Promise<string> {
  const now = Date.now()
  if (cachedToken && now < tokenExpiry) return cachedToken
  const clientId = process.env.KICK_CLIENT_ID
  const clientSecret = process.env.KICK_CLIENT_SECRET
  if (!clientId || !clientSecret) throw new StreamPlatformNotConfiguredError("Kick no configurado")
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    // Credenciales en el cuerpo, nunca en la URL ni en los logs.
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`Kick OAuth ${res.status}`)
  const data = (await res.json()) as { access_token: string; expires_in?: number }
  cachedToken = data.access_token
  tokenExpiry = now + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000
  return cachedToken
}

async function kickGet<T>(path: string, params: URLSearchParams, retry = true): Promise<T> {
  const token = await kickToken()
  const res = await fetch(`${API}/${path}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  })
  if (res.status === 401 && retry) {
    cachedToken = ""
    tokenExpiry = 0
    return kickGet<T>(path, params, false)
  }
  if (!res.ok) throw new Error(`Kick API ${res.status}`)
  return (await res.json()) as T
}

interface KickChannel {
  slug: string
  broadcaster_user_id?: number
  stream_title?: string
  stream?: { is_live?: boolean; viewer_count?: number; start_time?: string; thumbnail?: string } | null
}

export interface KickLive {
  slug: string
  title: string
  viewers: number | null
  startedAt: string | null
  thumbnailUrl: string
  avatarUrl: string | null
}

function chunkList<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Canales de Kick en directo entre `slugs` (minúsculas). */
export async function fetchKickLive(slugs: string[]): Promise<KickLive[]> {
  if (slugs.length === 0) return []
  const batches = await Promise.all(
    chunkList(slugs, KICK_BATCH).map((group) => {
      const params = new URLSearchParams()
      for (const slug of group) params.append("slug", slug)
      return kickGet<{ data?: KickChannel[] }>("channels", params)
    }),
  )
  const live = batches.flatMap((b) => b.data ?? []).filter((c) => c.stream?.is_live && slugs.includes(c.slug.toLowerCase()))
  const avatars = await fetchKickAvatars(live.map((c) => c.broadcaster_user_id).filter((id): id is number => Number.isInteger(id)))
  return live.map((c) => ({
    slug: c.slug.toLowerCase(),
    title: (c.stream_title ?? "").slice(0, 140),
    viewers: Number.isFinite(c.stream?.viewer_count) ? Number(c.stream!.viewer_count) : null,
    startedAt: c.stream?.start_time && Number.isFinite(Date.parse(c.stream.start_time)) ? new Date(c.stream.start_time).toISOString() : null,
    thumbnailUrl: c.stream?.thumbnail?.startsWith("https://") ? c.stream.thumbnail : "",
    avatarUrl: c.broadcaster_user_id ? avatars.get(c.broadcaster_user_id) ?? null : null,
  }))
}

async function fetchKickAvatars(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map()
  try {
    const params = new URLSearchParams()
    for (const id of ids.slice(0, KICK_BATCH)) params.append("id", String(id))
    const res = await kickGet<{ data?: { user_id: number; profile_picture?: string }[] }>("users", params)
    return new Map((res.data ?? []).filter((u) => u.profile_picture?.startsWith("https://")).map((u) => [u.user_id, u.profile_picture!]))
  } catch {
    return new Map()
  }
}
