import sql from "@/lib/db"

export interface RegisteredParticipant {
  alias: string
  twitch_username: string | null
}

/**
 * Busca un participante registrado por Riot ID (sin distinguir mayúsculas).
 *
 * Los endpoints públicos que consultan la API de Riot por Riot ID deben llamarlo
 * ANTES de usar la clave: así solo se consultan jugadores inscritos en SoloGae y el
 * sitio no funciona como proxy abierto de la API de Riot.
 */
export async function findParticipantByRiotId(
  gameName: string,
  tagLine: string,
): Promise<RegisteredParticipant | null> {
  const rows = (await sql`
    SELECT alias, twitch_username
    FROM participants
    WHERE LOWER(game_name) = LOWER(${gameName}) AND LOWER(tag_line) = LOWER(${tagLine})
    LIMIT 1
  `) as RegisteredParticipant[]
  return rows[0] ?? null
}
