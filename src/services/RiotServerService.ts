import { withServerCache } from "@/lib/serverCache"
import { DEFAULT_PLATFORM, accountRouteHost, platformHost, type PlatformId } from "@/constants/regions"

export interface RiotAccount {
  puuid: string
  gameName: string
  tagLine: string
}

export interface RiotLeagueEntry {
  queueType: string
  tier: string
  rank: string
  leaguePoints: number
  wins: number
  losses: number
}

function riotHeaders() {
  return { "X-Riot-Token": process.env.RIOT_API_KEY ?? "" }
}

export async function getAccount(gameName: string, tagLine: string, platform: PlatformId = DEFAULT_PLATFORM): Promise<RiotAccount> {
  const url = `${accountRouteHost(platform)}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`
  const res = await fetch(url, { headers: riotHeaders(), next: { revalidate: 300 } })
  if (!res.ok) {
    if (res.status === 404) throw new Error("PLAYER_NOT_FOUND")
    throw new Error(`Riot account API error: ${res.status}`)
  }
  return res.json()
}

export class RiotHttpError extends Error {
  constructor(public readonly status: number) {
    super(`Riot league API error: ${status}`)
  }
}

async function getLeagueEntries(puuid: string, platform: PlatformId): Promise<RiotLeagueEntry[]> {
  const url = `${platformHost(platform)}/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`
  const res = await fetch(url, { headers: riotHeaders(), next: { revalidate: 120 } })
  if (!res.ok) {
    // Sin el cuerpo de la respuesta en los registros (puede incluir datos de la cuenta).
    console.error(`[Riot] getLeagueEntries ${res.status}`)
    throw new RiotHttpError(res.status)
  }
  return res.json()
}

export async function fetchRiotPlayerSoloQ(
  gameName: string,
  tagLine: string,
  knownPuuid?: string | null,
  platform: PlatformId = DEFAULT_PLATFORM,
) {
  const cacheKey = `riot:soloq:${platform}:${gameName.toLowerCase()}#${tagLine.toLowerCase()}`
  return withServerCache(cacheKey, 120, async () => {
    let puuid = knownPuuid ?? ""

    if (!puuid) {
      try {
        const account = await getAccount(gameName, tagLine, platform)
        puuid = account.puuid
      } catch (err) {
        if (err instanceof Error && err.message === "PLAYER_NOT_FOUND") {
          return {
            puuid: "",
            riotId: `${gameName}#${tagLine}`,
            soloQ: null,
          }
        }
        throw err
      }
    }

    let entries: RiotLeagueEntry[]
    try {
      entries = await getLeagueEntries(puuid, platform)
    } catch (err) {
      // RF-79: un PUUID almacenado que Riot rechaza (400: se cifró con otra clave de API) se
      // verifica UNA vez por Riot ID. Un cambio de Riot ID no invalida el PUUID: solo se
      // vuelve a resolver ante este rechazo explícito, nunca por un 404 de Riot ID.
      if (!(knownPuuid && err instanceof RiotHttpError && err.status === 400)) throw err
      const account = await getAccount(gameName, tagLine, platform)
      puuid = account.puuid
      entries = await getLeagueEntries(puuid, platform)
    }
    const soloQEntry = entries.find((e) => e.queueType === "RANKED_SOLO_5x5")

    return {
      puuid,
      riotId: `${gameName}#${tagLine}`,
      soloQ: soloQEntry
        ? {
            tier: soloQEntry.tier,
            rank: soloQEntry.rank,
            lp: soloQEntry.leaguePoints,
            wins: soloQEntry.wins,
            losses: soloQEntry.losses,
          }
        : null,
    }
  })
}
