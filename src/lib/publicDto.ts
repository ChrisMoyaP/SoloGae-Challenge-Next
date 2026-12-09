import type { MatchTeamMember } from "@/types/MatchSummary"

/**
 * RF-109 — Conversión a DTO público de los jugadores de una partida.
 * `match_participants.participants_json` guarda el PUUID de los 10 jugadores (lo necesita la
 * ingesta); la respuesta pública solo incluye nombre, campeón y equipo.
 */
type StoredTeamMember = { puuid?: string; championName: string; teamId: number; name: string }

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
