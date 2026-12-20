import { NextRequest, NextResponse } from "next/server"
import { findParticipantByRiotId } from "@/lib/participantLookup"
import { enforceRateLimit } from "@/lib/rateLimit"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"
import { computeIngestWindow } from "@/lib/ingest/matchDetail"
import type { MatchTeamMember } from "@/types/MatchSummary"

import { accountRouteHost, matchHostForMatchId, matchRouteHost, platformHost, resolvePlatform } from "@/constants/regions"

function riotHeaders() {
  return { "X-Riot-Token": process.env.RIOT_API_KEY ?? "" }
}

interface RiotAccount { puuid: string }

interface LeagueEntry {
  queueType: string
  tier: string
  rank: string
  leaguePoints: number
  wins: number
  losses: number
}

interface MatchParticipant {
  puuid: string
  championName: string
  kills: number
  deaths: number
  assists: number
  win: boolean
  teamPosition: string
  totalMinionsKilled: number
  item0: number; item1: number; item2: number
  item3: number; item4: number; item5: number; item6: number
  challenges?: { killParticipation?: number; damagePerMinute?: number }
  perks?: { styles: { selections: { perk: number }[] }[] }
  teamId: number
  riotIdGameName?: string
  summonerName?: string
}

interface MatchDetail {
  metadata: { matchId: string }
  info: {
    gameDuration: number
    gameStartTimestamp: number
    participants: MatchParticipant[]
  }
}

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, { bucketId: "api:player", limit: 30, windowMs: 60_000 })
  if (limited) return limited

  const { searchParams } = new URL(req.url)
  const gameName = searchParams.get("gameName") ?? ""
  const tagLine  = searchParams.get("tagLine")  ?? ""

  if (!gameName || !tagLine) {
    return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 })
  }

  // Rank/LP/W-L de soloQ vienen de Riot (temporada ranked). Las partidas listadas se
  // limitan a la ventana del torneo; antes del inicio no se piden partidas.
  const cfg = getEventConfig()
  const { window: matchWindow } = computeIngestWindow(Date.now(), cfg)
  const cacheKey = eventCacheKey(`api:player:${gameName.toLowerCase()}#${tagLine.toLowerCase()}`, cfg)
  const result = await withServerCache(cacheKey, 180, async () => {
    // Solo participantes registrados: se valida en la base ANTES de usar la clave de
    // Riot, para que el endpoint no funcione como proxy abierto de la API.
    const dbRow = await findParticipantByRiotId(gameName, tagLine)
    if (!dbRow) return { _status: 404 as const }
    const platform = resolvePlatform(dbRow.region)

    // RF-79: con PUUID almacenado no se consulta Riot por Riot ID (una llamada menos por perfil).
    // Solo se resuelve por Riot ID si no hay PUUID o si Riot rechaza el almacenado (400).
    const resolveAccount = async (): Promise<RiotAccount | 404 | 502> => {
      const accountRes = await fetch(
        `${accountRouteHost(platform)}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
        { headers: riotHeaders(), next: { revalidate: 300 } }
      )
      if (accountRes.status === 404) return 404
      if (!accountRes.ok) return 502
      return (await accountRes.json()) as RiotAccount
    }
    const leagueFor = (puuid: string) =>
      fetch(
        `${platformHost(platform)}/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`,
        { headers: riotHeaders(), next: { revalidate: 120 } }
      )

    let puuid = dbRow.puuid
    let leagueRes = puuid ? await leagueFor(puuid) : null
    if (!puuid || leagueRes?.status === 400) {
      // Sin PUUID, o PUUID cifrado con otra clave de API (400): verificar por Riot ID.
      const resolved = await resolveAccount()
      if (resolved === 404) return { _status: 404 as const }
      if (resolved === 502) return { _status: 502 as const }
      puuid = resolved.puuid
      leagueRes = await leagueFor(puuid)
    }
    const account: RiotAccount = { puuid }

    const matchIdsRes = matchWindow
      ? await fetch(
          `${matchRouteHost(platform)}/lol/match/v5/matches/by-puuid/${encodeURIComponent(account.puuid)}/ids` +
            `?queue=420&startTime=${matchWindow.startTime}&endTime=${matchWindow.endTime}&start=0&count=5`,
          { headers: riotHeaders(), next: { revalidate: 180 } }
        )
      : null

    const leagueEntries: LeagueEntry[] = leagueRes?.ok   ? await leagueRes.json()    : []
    const matchIds: string[]            = matchIdsRes?.ok ? await matchIdsRes.json() : []

    const soloQ = leagueEntries.find((e) => e.queueType === "RANKED_SOLO_5x5") ?? null

    const matchDetails = await Promise.all(
      matchIds.map(async (id) => {
        const res = await fetch(
          `${matchHostForMatchId(id, platform)}/lol/match/v5/matches/${encodeURIComponent(id)}`,
          { headers: riotHeaders(), cache: "force-cache" }
        )
        if (!res.ok) return null
        return res.json() as Promise<MatchDetail>
      })
    )

    const matches: {
      matchId: string; win: boolean; championName: string
      kills: number; deaths: number; assists: number; duration: number
      teamPosition: string; totalMinionsKilled: number
      item0: number; item1: number; item2: number
      item3: number; item4: number; item5: number; item6: number
      killParticipation: number | null
      damagePerMinute: number | null
      keystoneId: number | null
      gameStartTimestamp: number
      participants: MatchTeamMember[]
    }[] = []

    for (const detail of matchDetails) {
      if (!detail) continue
      if (!matchWindow || detail.info.gameStartTimestamp < cfg.start.getTime() || detail.info.gameStartTimestamp >= cfg.end.getTime()) continue
      const p = detail.info.participants.find((pt) => pt.puuid === account.puuid)
      if (!p) continue
      matches.push({
        matchId:             detail.metadata.matchId,
        win:                 p.win,
        championName:        p.championName,
        kills:               p.kills,
        deaths:              p.deaths,
        assists:             p.assists,
        duration:            detail.info.gameDuration,
        teamPosition:        p.teamPosition ?? "",
        totalMinionsKilled:  p.totalMinionsKilled ?? 0,
        item0:               p.item0 ?? 0,
        item1:               p.item1 ?? 0,
        item2:               p.item2 ?? 0,
        item3:               p.item3 ?? 0,
        item4:               p.item4 ?? 0,
        item5:               p.item5 ?? 0,
        item6:               p.item6 ?? 0,
        killParticipation:   p.challenges?.killParticipation ?? null,
        damagePerMinute:     p.challenges?.damagePerMinute    ?? null,
        keystoneId:          p.perks?.styles?.[0]?.selections?.[0]?.perk ?? null,
        gameStartTimestamp:  detail.info.gameStartTimestamp,
        // RF-109: sin PUUID de los 10 jugadores (incluye a jugadores ajenos al torneo).
        participants:        detail.info.participants.map((pt) => ({
          championName: pt.championName,
          teamId:       pt.teamId,
          name:         pt.riotIdGameName ?? pt.summonerName ?? "",
        })),
      })
    }

    const champMap: Record<string, { wins: number; games: number }> = {}
    for (const m of matches) {
      if (!champMap[m.championName]) champMap[m.championName] = { wins: 0, games: 0 }
      champMap[m.championName].games++
      if (m.win) champMap[m.championName].wins++
    }
    const topChamps = Object.entries(champMap)
      .sort((a, b) => b[1].games - a[1].games)
      .slice(0, 5)
      .map(([name, stats]) => ({ name, ...stats }))

    return {
      _status: 200 as const,
      data: {
        gameName,
        tagLine,
        soloQ: soloQ
          ? { tier: soloQ.tier, rank: soloQ.rank, leaguePoints: soloQ.leaguePoints, wins: soloQ.wins, losses: soloQ.losses }
          : null,
        region:         platform,
        alias:          dbRow.alias          ?? null,
        twitchUsername: dbRow.twitch_username ?? null,
        streamUrl:      dbRow.stream_url      ?? null,
        matches,
        topChamps,
      },
    }
  })

  if (result._status === 404) return NextResponse.json({ error: "Jugador no registrado" }, { status: 404 })
  if (result._status === 502) return NextResponse.json({ error: "No se pudo obtener la información de Riot" }, { status: 502 })

  return NextResponse.json(result.data, {
    headers: { "Cache-Control": "public, s-maxage=180, stale-while-revalidate=360" },
  })
}
