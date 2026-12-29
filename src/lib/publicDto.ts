import type { ScorePlayer } from "@/lib/soloScore"
import type { MatchTeamMember } from "@/types/MatchSummary"
import type { MatchPerformance } from "@/types/Performance"

/**
 * RF-109 — Conversión a DTO público de los jugadores de una partida.
 * `match_participants.participants_json` guarda el PUUID de los 10 jugadores (lo necesita la
 * ingesta); la respuesta pública solo incluye nombre, campeón, equipo, K/D/A, CS y SoloGae Score.
 */
export interface StoredTeamMember {
  puuid?: string
  championName: string
  teamId: number
  name: string
  /** Ausente en partidas guardadas antes de dic-2026. */
  stats?: StoredPlayerStats
}

/**
 * Estadísticas de cada uno de los diez jugadores, con los nombres de Riot Match V5, en el JSONB existente.
 * De los demás jugadores solo se guarda lo necesario para el SoloGae Score y las barras de daño
 * (minimización de datos de terceros). `null` = Riot no lo entregó.
 */
export interface StoredPlayerStats {
  win: boolean | null
  teamPosition: string
  kills: number | null
  deaths: number | null
  assists: number | null
  totalMinionsKilled: number | null
  neutralMinionsKilled: number | null
  totalDamageDealtToChampions: number | null
  totalDamageTaken: number | null
  visionScore: number | null
  /** Solo en la fila del propio participante. */
  own?: OwnPlayerStats
}

export interface OwnPlayerStats {
  champLevel: number | null
  goldEarned: number | null
  totalDamageDealt: number | null
  damageSelfMitigated: number | null
  damageDealtToObjectives: number | null
  damageDealtToTurrets: number | null
  totalHealsOnTeammates: number | null
  totalDamageShieldedOnTeammates: number | null
  timeCCingOthers: number | null
  wardsPlaced: number | null
  wardsKilled: number | null
  detectorWardsPlaced: number | null
  /** Ausente en partidas guardadas antes de registrarlo. */
  pentaKills?: number | null
  /** item0…item6 (item6 = accesorio). */
  items: (number | null)[]
}

/** `players` y `performances` siguen el mismo orden que `members`. */
export function toTeamMembers(members: StoredTeamMember[], players: ScorePlayer[], performances: MatchPerformance[], ownIndex: number): MatchTeamMember[] {
  return members.map((m, i) => {
    const { kills, deaths, assists, cs } = players[i]
    const { status, score, position, tied, distinctions } = performances[i]
    return { championName: m.championName, teamId: m.teamId, name: m.name, isOwn: i === ownIndex, kills, deaths, assists, cs, status, score, position, tied, distinctions }
  })
}
