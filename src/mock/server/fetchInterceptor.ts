import type { MockMatchRow, MockParticipant } from "../../../mocks/types"
import { activeStreams, liveRank, playedMatches, simNow, world } from "./store"
import { DEMO_STREAMER } from "@/mock/demo"
import { isDemoMode } from "@/mock/guard"

/**
 * RF-84/88 — `fetch` del servidor en modo simulación.
 *
 * - Riot (account-v1, league-v4, spectator-v5, match-v5) y Twitch (OAuth, Helix) se responden
 *   con los datos ficticios, sin salir del proceso.
 * - Cualquier otro host externo (incluidos *.neon.tech, Data Dragon y CDNs) se BLOQUEA.
 * - Solo se deja pasar el tráfico local (localhost / 127.0.0.1 / ::1).
 */
const RIOT_HOST = /\.api\.riotgames\.com$/i
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"])

type FetchFn = typeof fetch

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// ─────────────────────────────── Riot ───────────────────────────────

function findByRiotId(gameName: string, tagLine: string): MockParticipant | undefined {
  const g = gameName.toLowerCase()
  const t = tagLine.toLowerCase()
  return world().participants.find((p) => p.gameName.toLowerCase() === g && p.tagLine.toLowerCase() === t)
}

function findByPuuid(puuid: string) {
  return world().participants.find((p) => p.puuid === puuid)
}

export function leagueEntries(p: MockParticipant) {
  const rank = liveRank(p)
  if (!rank) return []
  let wins = p.seasonRecord.wins
  let losses = p.seasonRecord.losses
  for (const m of playedMatches()) {
    if (m.participantId !== p.id || m.gameDuration < 300) continue
    if (m.win) wins++
    else losses++
  }
  return [{
    leagueId: `sim-league-${rank.tier.toLowerCase()}`, queueType: "RANKED_SOLO_5x5", tier: rank.tier, rank: rank.rank,
    leaguePoints: rank.lp, wins, losses, puuid: p.puuid, hotStreak: false, veteran: false, freshBlood: false, inactive: false,
  }]
}

/** El generador entrega CS totales: en la jungla, la mayor parte son monstruos. */
export function splitMockCs(m: MockMatchRow): { totalMinionsKilled: number; neutralMinionsKilled: number } {
  const neutral = m.teamPosition === "JUNGLE" ? Math.round(m.totalMinionsKilled * 0.8) : 0
  return { totalMinionsKilled: m.totalMinionsKilled - neutral, neutralMinionsKilled: neutral }
}

/** Pentakills ficticios: solo en partidas con muchos asesinatos. */
export const mockPentaKills = (m: MockMatchRow): number => (m.kills >= 16 ? 1 : 0)

/** Partida en formato match-v5 con los 10 jugadores (los rivales con estadísticas deterministas). */
export function matchDetail(matchId: string) {
  const rows = playedMatches().filter((m) => m.matchId === matchId)
  if (rows.length === 0) return null
  const ref = rows[0]
  const byPuuid = new Map<string, MockMatchRow>()
  const ps = new Map(world().participants.map((p) => [p.id, p]))
  for (const r of rows) {
    const p = ps.get(r.participantId)
    if (p) byPuuid.set(p.puuid, r)
  }
  const winningTeam = ref.win ? ref.teamId : ref.teamId === 100 ? 200 : 100
  const roles = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]
  const participants = ref.participants.map((pt, i) => {
    const own = byPuuid.get(pt.puuid)
    const h = hashString(`${matchId}:${pt.puuid}`)
    const base = {
      puuid: pt.puuid, riotIdGameName: pt.name, riotIdTagline: own ? "SIM" : "RIV", championName: pt.championName,
      teamId: pt.teamId, win: pt.teamId === winningTeam,
    }
    const minutes = ref.gameDuration / 60
    const taken = { totalDamageTaken: Math.round(minutes * (450 + (h % 600))), totalDamageDealt: Math.round(minutes * (3500 + (h % 2500))), wardsPlaced: 5 + (h % 14), wardsKilled: (h >> 3) % 7 }
    if (own) {
      return {
        ...base, kills: own.kills, deaths: own.deaths, assists: own.assists, teamPosition: own.teamPosition,
        ...splitMockCs(own), ...taken, goldEarned: own.goldEarned, pentaKills: mockPentaKills(own),
        totalDamageDealtToChampions: own.totalDamageDealtToChampions, visionScore: own.visionScore,
        item0: own.items[0], item1: own.items[1], item2: own.items[2], item3: own.items[3], item4: own.items[4], item5: own.items[5], item6: own.items[6],
        challenges: { killParticipation: own.killParticipation, damagePerMinute: own.damagePerMinute },
        perks: { styles: [{ description: "primaryStyle", selections: [{ perk: own.keystoneId }] }] },
      }
    }
    return {
      ...base, ...taken, kills: h % 11, deaths: (h >> 4) % 10, assists: (h >> 8) % 14, teamPosition: roles[i % 5],
      totalMinionsKilled: Math.round(minutes * (3 + ((h >> 12) % 5))), neutralMinionsKilled: 0, goldEarned: Math.round(minutes * 380),
      totalDamageDealtToChampions: Math.round(minutes * 520), visionScore: Math.round(minutes),
      item0: 3006, item1: 0, item2: 0, item3: 0, item4: 0, item5: 0, item6: 3340,
      challenges: { killParticipation: ((h >> 16) % 60) / 100 + 0.2, damagePerMinute: 400 + ((h >> 6) % 400) },
      perks: { styles: [{ description: "primaryStyle", selections: [{ perk: 8005 }] }] },
    }
  })
  return {
    metadata: { dataVersion: "2", matchId, participants: participants.map((p) => p.puuid) },
    info: {
      gameCreation: ref.gameStartTimestamp - 60_000, gameStartTimestamp: ref.gameStartTimestamp,
      gameEndTimestamp: ref.gameStartTimestamp + ref.gameDuration * 1000, gameDuration: ref.gameDuration,
      gameMode: ref.gameMode, queueId: ref.queueId, platformId: matchId.split("_")[0], participants,
    },
  }
}

function riotResponse(url: URL): Response {
  const parts = url.pathname.split("/").map(decodeURIComponent)
  const p = url.pathname

  if (p.startsWith("/riot/account/v1/accounts/by-riot-id/")) {
    const [gameName, tagLine] = parts.slice(-2)
    const found = findByRiotId(gameName, tagLine)
    if (found) return json({ puuid: found.puuid, gameName: found.gameName, tagLine: found.tagLine })
    // Riot IDs nuevos con etiqueta SIM "existen" (permite probar el importador CSV).
    if (tagLine.toLowerCase() === "sim") return json({ puuid: `sim-puuid-csv-${hashString(gameName.toLowerCase()).toString(16)}`, gameName, tagLine })
    return json({ status: { message: "Data not found", status_code: 404 } }, 404)
  }
  if (p.startsWith("/riot/account/v1/accounts/by-puuid/")) {
    const found = findByPuuid(parts[parts.length - 1])
    return found ? json({ puuid: found.puuid, gameName: found.gameName, tagLine: found.tagLine }) : json({}, 404)
  }
  if (p.startsWith("/lol/league/v4/entries/by-puuid/")) {
    const found = findByPuuid(parts[parts.length - 1])
    return json(found ? leagueEntries(found) : [])
  }
  if (p.startsWith("/lol/spectator/v5/active-games/by-summoner/")) {
    return json({ status: { message: "Data not found - spectator game info isn't found", status_code: 404 } }, 404)
  }
  if (p.startsWith("/lol/match/v5/matches/by-puuid/")) {
    const found = findByPuuid(parts[parts.length - 2])
    if (!found) return json([])
    const qs = url.searchParams
    const startTime = qs.has("startTime") ? Number(qs.get("startTime")) * 1000 : -Infinity
    const endTime = qs.has("endTime") ? Number(qs.get("endTime")) * 1000 : Infinity
    const queue = qs.get("queue")
    const start = Number(qs.get("start") ?? 0)
    const count = Math.min(100, Number(qs.get("count") ?? 20))
    const ids = playedMatches()
      .filter((m) => m.participantId === found.id && m.gameStartTimestamp >= startTime && m.gameStartTimestamp <= endTime && (!queue || String(m.queueId) === queue))
      .sort((a, b) => b.gameStartTimestamp - a.gameStartTimestamp)
      .map((m) => m.matchId)
    return json(ids.slice(start, start + count))
  }
  if (p.startsWith("/lol/match/v5/matches/")) {
    const detail = matchDetail(parts[parts.length - 1])
    return detail ? json(detail) : json({ status: { message: "Data not found - match file not found", status_code: 404 } }, 404)
  }
  return json({ status: { message: "Ruta de Riot no simulada", status_code: 404 } }, 404)
}

/**
 * Ciclo 7 — Falla simulada de Riot (panel → Trabajos programados). Afecta a todas las consultas a
 * Riot simuladas mientras esté activa:
 *  - server_error: 503 en cada solicitud (el cliente reintenta con backoff y luego desiste).
 *  - rate_limit: una de cada tres solicitudes responde 429 con Retry-After: 1.
 *  - key_expired: 401 (clave inválida o expirada): los trabajos abortan sin reintentar.
 */
let faultCounter = 0
export function riotFaultResponse(fault: string): Response | null {
  if (fault === "server_error") return json({ status: { message: "Service unavailable (simulado)", status_code: 503 } }, 503)
  if (fault === "key_expired") return json({ status: { message: "Unknown apikey (simulado)", status_code: 401 } }, 401)
  if (fault === "rate_limit" && faultCounter++ % 3 === 0) {
    return new Response(JSON.stringify({ status: { message: "Rate limit exceeded (simulado)", status_code: 429 } }), {
      status: 429, headers: { "content-type": "application/json", "Retry-After": "1" },
    })
  }
  return null
}

// ─────────────────────────────── Twitch ───────────────────────────────

async function twitchResponse(url: URL): Promise<Response> {
  const w = world()
  if (url.hostname === "id.twitch.tv") return json({ access_token: "sim-token-inerte", expires_in: 3600, token_type: "bearer" })
  const mode = w.state.twitch.mode
  if (mode === "error") return json({ error: "Service Unavailable", status: 503 }, 503)
  if (mode === "loading") await sleep(8_000)
  if (w.state.twitch.failPlatforms?.includes("twitch")) return json({ error: "Service Unavailable", status: 503 }, 503)
  const logins = url.searchParams.getAll(url.pathname.endsWith("/users") ? "login" : "user_login").map((l) => l.toLowerCase())
  if (url.pathname.endsWith("/streams")) {
    const now = simNow(w)
    const data = activeStreams(w)
      .filter((s) => (s.platform ?? "twitch") === "twitch" && logins.includes(s.twitchUsername.toLowerCase()))
      .map((s) => ({
        id: `sim-${s.twitchUsername}`, user_login: s.twitchUsername, user_name: s.twitchUsername, game_name: "League of Legends",
        type: "live", title: s.title, viewer_count: s.viewers,
        started_at: new Date(now - s.startedMinutesAgo * 60_000).toISOString(),
        // Relativa al propio sitio: la miniatura se genera localmente (sin CDN de Twitch).
        thumbnail_url: `/api/mock/thumbnail?channel=${encodeURIComponent(s.twitchUsername)}&w={width}&h={height}`,
      }))
    return json({ data, pagination: {} })
  }
  if (url.pathname.endsWith("/users")) {
    // Sin avatares remotos: la interfaz usa la miniatura local o la inicial.
    return json({ data: logins.map((login) => ({ id: `sim-${login}`, login, display_name: login })) })
  }
  return json({ data: [] })
}

// ─────────────────────── Kick y YouTube (Ciclo 8) ───────────────────────

const KICK_HOSTS = new Set(["id.kick.com", "api.kick.com"])
const YOUTUBE_HOST = "www.googleapis.com"

function platformStreams(w: ReturnType<typeof world>, platform: "kick" | "youtube") {
  return activeStreams(w).filter((s) => s.platform === platform)
}

async function kickResponse(url: URL): Promise<Response> {
  const w = world()
  if (url.hostname === "id.kick.com") return json({ access_token: "sim-kick-token-inerte", expires_in: 3600, token_type: "Bearer" })
  if (w.state.twitch.mode === "error" || w.state.twitch.failPlatforms?.includes("kick")) return json({ message: "Service Unavailable" }, 503)
  if (w.state.twitch.mode === "loading") await sleep(8_000)
  if (url.pathname === "/public/v1/channels") {
    const slugs = url.searchParams.getAll("slug").map((x) => x.toLowerCase())
    const live = platformStreams(w, "kick")
    const now = simNow(w)
    const data = slugs.map((slug, i) => {
      const s = live.find((x) => x.twitchUsername.toLowerCase() === slug)
      return {
        slug, broadcaster_user_id: 9000 + i, stream_title: s?.title ?? "",
        stream: s
          ? { is_live: true, viewer_count: s.viewers, start_time: new Date(now - s.startedMinutesAgo * 60_000).toISOString(), thumbnail: "" }
          : { is_live: false, viewer_count: 0 },
      }
    })
    return json({ data, message: "OK" })
  }
  // Sin avatares remotos en la simulación.
  if (url.pathname === "/public/v1/users") return json({ data: [], message: "OK" })
  return json({ data: [] })
}

async function youtubeResponse(url: URL): Promise<Response> {
  const w = world()
  if (w.state.twitch.mode === "error" || w.state.twitch.failPlatforms?.includes("youtube")) return json({ error: { code: 503, message: "Backend Error" } }, 503)
  if (w.state.twitch.mode === "loading") await sleep(8_000)
  const live = platformStreams(w, "youtube")
  const path = url.pathname.replace("/youtube/v3/", "")
  if (path === "channels") {
    const handle = (url.searchParams.get("forHandle") ?? url.searchParams.get("id") ?? "").replace(/^@/, "").toLowerCase()
    return json({ items: handle ? [{ id: `UCsim${handle}`, contentDetails: { relatedPlaylists: { uploads: `UUsim-${handle}` } }, snippet: { thumbnails: {} } }] : [] })
  }
  if (path === "playlistItems") {
    const handle = (url.searchParams.get("playlistId") ?? "").replace(/^UUsim-/, "")
    const isLive = live.some((s) => s.twitchUsername.toLowerCase() === handle)
    return json({ items: [{ contentDetails: { videoId: isLive ? `simlive-${handle}` : `simold-${handle}` } }] })
  }
  if (path === "videos") {
    const now = simNow(w)
    const items = (url.searchParams.get("id") ?? "").split(",").filter(Boolean).map((id) => {
      const handle = id.replace(/^sim(live|old)-/, "")
      const s = id.startsWith("simlive-") ? live.find((x) => x.twitchUsername.toLowerCase() === handle) : undefined
      return {
        id,
        snippet: { title: s?.title ?? "Video anterior", liveBroadcastContent: s ? "live" : "none", thumbnails: {} },
        liveStreamingDetails: s ? { concurrentViewers: String(s.viewers), actualStartTime: new Date(now - s.startedMinutesAgo * 60_000).toISOString() } : undefined,
      }
    })
    return json({ items })
  }
  return json({ items: [] })
}

// ─────────────────────────────── Instalación ───────────────────────────────

function toUrl(input: RequestInfo | URL): URL | null {
  try {
    if (input instanceof URL) return input
    if (typeof input === "string") return new URL(input)
    return new URL(input.url)
  } catch {
    return null
  }
}

/** RF-101 — Única consulta real permitida en DEMO: el estado del canal de la demostración. */
export function demoTwitchAllowed(url: URL): boolean {
  if (url.protocol !== "https:") return false
  if (url.hostname === "id.twitch.tv") return url.pathname === "/oauth2/token"
  if (url.hostname !== "api.twitch.tv") return false
  const key = url.pathname === "/helix/streams" ? "user_login" : url.pathname === "/helix/users" ? "login" : null
  if (!key) return false
  const logins = url.searchParams.getAll(key).map((l) => l.toLowerCase())
  return logins.length > 0 && logins.every((l) => l === DEMO_STREAMER.twitch)
}

const blockedHosts = new Set<string>()

export async function mockFetchResponse(input: RequestInfo | URL): Promise<Response | "passthrough"> {
  const url = toUrl(input)
  if (!url) return "passthrough"
  const host = url.hostname.toLowerCase()
  if (LOCAL_HOSTS.has(host)) return "passthrough"

  const isRiot = RIOT_HOST.test(host)
  const isTwitch = host === "api.twitch.tv" || host === "id.twitch.tv"
  // RF-101: en DEMO, Twitch real solo para el canal de la demo (token + streams/users de flyypy).
  if (isTwitch && isDemoMode()) {
    if (demoTwitchAllowed(url)) return "passthrough"
    throw new TypeError("Consulta de Twitch no permitida en el modo DEMO.")
  }
  const isKick = KICK_HOSTS.has(host)
  const isYouTube = host === YOUTUBE_HOST && url.pathname.startsWith("/youtube/v3/")
  if ((isKick || isYouTube) && !isDemoMode()) {
    if (world().state.apiErrors) return json({ message: "Error simulado" }, 503)
    return isKick ? kickResponse(url) : youtubeResponse(url)
  }
  if (isRiot || isTwitch) {
    if (world().state.apiErrors) return json({ status: { message: "Error simulado", status_code: 503 } }, 503)
    if (isRiot && !isDemoMode()) {
      const fault = riotFaultResponse(world().state.jobs?.riotFault ?? "none")
      if (fault) return fault
    }
    return isRiot ? riotResponse(url) : twitchResponse(url)
  }
  if (!blockedHosts.has(host)) {
    blockedHosts.add(host)
    console.warn(`[${isDemoMode() ? "modo DEMO" : "modo simulación"}] Acceso externo bloqueado: ${host}`)
  }
  throw new TypeError(`Acceso externo bloqueado por el modo ${isDemoMode() ? "DEMO" : "simulación"} (${host}).`)
}

interface FetchHolder {
  __sologaeMockFetch?: { guarded: FetchFn }
}

/** Marca de un `fetch` que Next.js envuelve (patch-fetch guarda el original en `_nextOriginalFetch`). */
type MaybeNextFetch = FetchFn & { _nextOriginalFetch?: unknown }

/**
 * Instala el `fetch` simulado de forma permanente.
 *
 * Causa del fallo anterior: en `next dev`, cada recompilación del servidor ejecuta `resetFetch()`
 * (next/dist/server/lib/router-server.js), que vuelve a asignar `globalThis.fetch` al `fetch` original
 * de Node. El interceptor quedaba marcado como instalado y no se reponía: las llamadas salían a Riot,
 * Twitch, etc. con las credenciales inertes de la simulación.
 *
 * Ahora `globalThis.fetch` es una propiedad con getter/setter: cualquier valor que se asigne (el
 * `fetch` original al recompilar, o el envoltorio de caché de Next) queda SIEMPRE detrás del filtro
 * simulado. El filtro responde con datos ficticios o bloquea el host; solo deja pasar lo permitido
 * (p. ej. el canal de la DEMO). Nunca hay alternativa real si la simulación falla: el error se propaga.
 */
export function installMockFetch() {
  const g = globalThis as typeof globalThis & FetchHolder
  const installed = g.__sologaeMockFetch
  const desc = Object.getOwnPropertyDescriptor(g, "fetch")
  if (installed && desc?.get) return

  // Destino de lo permitido ("passthrough"): el último fetch asignado que no nos envuelve.
  let base: FetchFn = (installed ? undefined : (g.fetch as FetchFn)) ?? (desc?.value as FetchFn)
  const guarded: FetchFn = installed?.guarded ?? (async (input, init) => {
    const result = await mockFetchResponse(input)
    return result === "passthrough" ? base(input, init) : result
  })
  // Lo que ve el código: el filtro, o el envoltorio de caché de Next construido sobre el filtro.
  let exposed: FetchFn = guarded

  Object.defineProperty(g, "fetch", {
    configurable: true,
    enumerable: true,
    get: () => exposed,
    set: (value: MaybeNextFetch) => {
      if (value === guarded || value?._nextOriginalFetch === guarded) {
        exposed = value // Next envolvió nuestro filtro: el filtro sigue en la cadena.
      } else if (typeof value === "function") {
        base = value // fetch original (recompilación) u otro envoltorio: queda detrás del filtro.
        exposed = guarded
      }
    },
  })
  g.__sologaeMockFetch = { guarded }
}
