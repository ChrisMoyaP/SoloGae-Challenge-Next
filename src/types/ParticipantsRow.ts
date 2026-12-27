import type { PublicRiotPlayer } from "./RiotPlayer"
import type { StreamChannel } from "@/lib/streams/streamUrl"

export type ParticipantRow = {
  base: {
    alias: string
    gameName: string
    tagLine: string
    twitch: string
    /** Plataforma Riot (p. ej. "LA2", "EUW1"). Ausente en datos anteriores a RF-02 → LA2. */
    region?: string
    /** Estado administrativo (RF-71/RF-92). Ausente antes de la migración → "active". */
    competitionStatus?: string
    /** Derecho a premios (RF-71/RF-92). Ausente antes de la migración → true. */
    prizeEligible?: boolean
    /** OBS-01: canal de directos (Twitch, Kick o YouTube); null sin canal. Ausente en datos antiguos. */
    stream?: StreamChannel | null
  }
  /** RF-109: sin PUUID. */
  data: PublicRiotPlayer
  /** Obsoleto: el estado «En directo» sale de la consulta compartida /api/twitch/live (OBS-02). */
  online: boolean
  /** RF-01: variación de LP en las últimas 24 h (src/lib/lpTrend.ts); null = datos insuficientes. */
  lpToday: number | null
  /** Hora real (ISO) de la lectura con la que se compara. Ausente en resultados congelados antiguos. */
  lpTrendSince?: string | null
  role: string | null
  streak: boolean[]
  lpUpDays: number
  lpDownDays: number
  inGame: boolean
  /** Partidas SoloQ registradas dentro del periodo del torneo (DB), no la temporada de Riot. */
  tournament: {
    games: number
    wins: number
    losses: number
  }
}
