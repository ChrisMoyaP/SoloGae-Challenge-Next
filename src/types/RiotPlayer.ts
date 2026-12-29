/** Datos de Riot de un participante (uso interno del servidor: incluye el PUUID). */
export type RiotPlayer = {
  puuid: string
  riotId: string
  soloQ: {
    tier: string
    rank: string
    lp: number
    wins: number
    losses: number
  } | null
}

/**
 * RF-109 — Versión pública (respuestas de /api/*): sin PUUID. El PUUID es un identificador
 * técnico estable de la cuenta que el frontend no necesita.
 */
export type PublicRiotPlayer = Omit<RiotPlayer, "puuid">

/** Quita el PUUID antes de enviar los datos al navegador. */
export function toPublicRiotPlayer(player: RiotPlayer): PublicRiotPlayer {
  return { riotId: player.riotId, soloQ: player.soloQ }
}
