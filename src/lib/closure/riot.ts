import { matchRouteHost, platformHost, type PlatformId } from "@/constants/regions"
import type { RiotClient } from "@/lib/ingest/riotClient"
import { RANKED_SOLO_QUEUE, type ObservationResult } from "./capture"

/**
 * RF-C6-14 — Lectura en Riot para la captura del cierre (sin caché: siempre datos actuales).
 * Usa el cliente con ritmo y reintentos de la ingesta (respeta el límite de la clave de API).
 * Nunca registra cuerpos de respuesta ni PUUID.
 */
interface LeagueEntry {
  queueType: string
  tier: string
  rank: string
  leaguePoints: number
  wins: number
  losses: number
}

class TransientError extends Error {}

async function getJson<T>(client: RiotClient, url: string, notFound: T | typeof NOT_FOUND_ERROR): Promise<T> {
  const res = await client.get(url)
  if (res.status === 404 && notFound !== NOT_FOUND_ERROR) return notFound
  if (!res.ok) throw new TransientError(`Riot respondió ${res.status}`)
  return (await res.json()) as T
}
const NOT_FOUND_ERROR = Symbol("404 es error")

export async function observeParticipant(
  client: RiotClient,
  participant: { puuid: string | null; platform: PlatformId },
  eventEndMs: number,
  nowMs: number,
): Promise<ObservationResult> {
  const { puuid, platform } = participant
  if (!puuid) return { ok: false, permanent: true, reason: "Sin PUUID registrado: no se puede verificar en Riot." }
  const id = encodeURIComponent(puuid)
  const endSec = Math.floor(eventEndMs / 1000)
  try {
    const active = await getJson<{ gameQueueConfigId?: number; gameStartTime?: number } | null>(
      client, `${platformHost(platform)}/lol/spectator/v5/active-games/by-summoner/${id}`, null,
    )
    const postClose = await getJson<string[]>(
      client, `${matchRouteHost(platform)}/lol/match/v5/matches/by-puuid/${id}/ids?startTime=${endSec}&queue=${RANKED_SOLO_QUEUE}&count=20`, NOT_FOUND_ERROR,
    )
    const before = await getJson<string[]>(
      client, `${matchRouteHost(platform)}/lol/match/v5/matches/by-puuid/${id}/ids?endTime=${endSec}&queue=${RANKED_SOLO_QUEUE}&count=5`, NOT_FOUND_ERROR,
    )
    let lastPreCloseMatch: { id: string; endMs: number } | null = null
    for (const matchId of before) {
      const detail = await getJson<{ info?: { gameStartTimestamp?: number; gameEndTimestamp?: number; gameDuration?: number } }>(
        client, `${matchRouteHost(platform)}/lol/match/v5/matches/${encodeURIComponent(matchId)}`, NOT_FOUND_ERROR,
      )
      const start = Number(detail.info?.gameStartTimestamp ?? 0)
      if (!(start > 0 && start < eventEndMs)) continue
      const end = Number(detail.info?.gameEndTimestamp ?? 0) || start + Number(detail.info?.gameDuration ?? 0) * 1000
      lastPreCloseMatch = { id: matchId, endMs: end }
      break
    }
    const entries = await getJson<LeagueEntry[]>(client, `${platformHost(platform)}/lol/league/v4/entries/by-puuid/${id}`, NOT_FOUND_ERROR)
    const solo = entries.find((e) => e.queueType === "RANKED_SOLO_5x5")
    return {
      ok: true,
      observation: {
        activeGame: active
          ? { queueId: Number(active.gameQueueConfigId ?? 0), startMs: Number(active.gameStartTime) > 0 ? Number(active.gameStartTime) : nowMs }
          : null,
        // Una partida que empezó justo antes del cierre no cuenta como posterior aunque Riot la incluya.
        postCloseMatchIds: postClose.filter((m) => m !== lastPreCloseMatch?.id),
        lastPreCloseMatch,
        soloQ: solo ? { tier: solo.tier, rank: solo.rank, lp: solo.leaguePoints, wins: solo.wins, losses: solo.losses } : null,
      },
    }
  } catch (err) {
    // Sin tiempo: se corta la ejecución (el resto se procesa en la siguiente, de forma idempotente).
    if (err instanceof Error && err.name === "DeadlineReachedError") throw err
    return { ok: false, permanent: false, reason: err instanceof TransientError ? err.message : "error de red" }
  }
}
