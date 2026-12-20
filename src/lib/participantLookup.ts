import sql from "@/lib/db"

export interface RegisteredParticipant {
  alias: string
  twitch_username: string | null
  /** Ciclo 8: enlace de streaming (Twitch, Kick o YouTube). null si la columna aún no existe. */
  stream_url?: string | null
  /** Plataforma Riot (RF-02). null si la columna aún no existe o no está definida. */
  region: string | null
  /** PUUID almacenado (RF-79): si existe, no se vuelve a consultar Riot por Riot ID. */
  puuid: string | null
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
    SELECT p.alias, to_jsonb(p) ->> 'twitch_username' AS twitch_username, to_jsonb(p) ->> 'region' AS region, p.puuid, to_jsonb(p) ->> 'stream_url' AS stream_url
    FROM participants p
    WHERE LOWER(game_name) = LOWER(${gameName}) AND LOWER(tag_line) = LOWER(${tagLine})
    LIMIT 1
  `) as RegisteredParticipant[]
  return rows[0] ?? null
}
