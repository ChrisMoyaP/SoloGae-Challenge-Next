import type { MatchSummary } from "./MatchSummary"

export interface PlayerProfileData {
  gameName: string
  tagLine: string
  soloQ: {
    tier: string
    rank: string
    leaguePoints: number
    wins: number
    losses: number
  } | null
  /** Plataforma Riot del participante (RF-02). */
  region?: string
  alias: string | null
  twitchUsername: string | null
  /** Ciclo 8: enlace de streaming genérico (Twitch, Kick o YouTube). */
  streamUrl?: string | null
  /** Últimas 5 partidas del torneo guardadas en Neon (misma fuente que el historial). */
  matches?: MatchSummary[]
  /** Campeones más jugados en todo el torneo. */
  topChamps?: {
    name: string
    games: number
    wins: number
  }[]
}
