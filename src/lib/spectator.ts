import { withServerCache } from "@/lib/serverCache"
import { platformHost, type PlatformId } from "@/constants/regions"

/**
 * RF-77 — Consulta única a spectator-v5 por participante.
 *
 * Antes, ranking (`/api/leaderboard`), `/api/riot/active-game` y `/api/riot/live-games` consultaban
 * cada uno spectator por separado: hasta 3 llamadas por participante por cada recarga. Ahora las
 * tres rutas comparten esta función con caché de 30 s por PUUID (y coalescencia de peticiones
 * en vuelo), así que una visita que carga ranking + partidas en vivo hace una sola llamada por
 * participante. Sin PUUID no se consulta Riot (no se resuelve el Riot ID solo para esto).
 *
 * 404 = no está en partida. Otros errores (429/5xx/red) se tratan como "sin partida" y también se
 * guardan 30 s, para no insistir contra un límite de tasa.
 */
export const SPECTATOR_TTL_SECONDS = 30

export interface SpectatorParticipant {
  puuid: string
  championId: number
  teamId: number
  spell1Id: number
  spell2Id: number
  riotId?: string
}

export interface SpectatorGame {
  gameId: number
  gameQueueConfigId: number
  gameLength: number
  gameStartTime: number
  participants: SpectatorParticipant[]
}

export async function fetchActiveGame(puuid: string | null | undefined, platform: PlatformId): Promise<SpectatorGame | null> {
  if (!puuid) return null
  return withServerCache(`riot:spectator:${platform}:${puuid}`, SPECTATOR_TTL_SECONDS, async () => {
    try {
      const res = await fetch(
        `${platformHost(platform)}/lol/spectator/v5/active-games/by-summoner/${encodeURIComponent(puuid)}`,
        { headers: { "X-Riot-Token": process.env.RIOT_API_KEY ?? "" }, next: { revalidate: SPECTATOR_TTL_SECONDS } },
      )
      if (!res.ok) return null
      return (await res.json()) as SpectatorGame
    } catch {
      return null
    }
  })
}
