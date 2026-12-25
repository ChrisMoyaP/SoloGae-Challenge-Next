import type { MatchTeamMember } from "@/types/MatchSummary"

/**
 * RF-109 — Conversión a DTO público de los jugadores de una partida.
 * `match_participants.participants_json` guarda el PUUID de los 10 jugadores (lo necesita la
 * ingesta); la respuesta pública solo incluye nombre, campeón y equipo.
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
  /** item0…item6 (item6 = accesorio). */
  items: (number | null)[]
}

export function toTeamMembers(raw: StoredTeamMember[] | string | null | undefined): MatchTeamMember[] {
  let list: unknown = raw
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw)
    } catch {
      list = []
    }
  }
  return (Array.isArray(list) ? (list as StoredTeamMember[]) : []).map((p) => ({
    championName: p.championName,
    teamId: p.teamId,
    name: p.name,
  }))
}
