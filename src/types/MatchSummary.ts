import type { MatchPerformance } from "./Performance"

/** RF-109 — Jugador de una partida tal como se publica: sin PUUID (incluye a jugadores ajenos al torneo). */
export interface MatchTeamMember {
  championName: string
  teamId: number
  name: string
}

export interface MatchSummary {
  matchId: string
  win: boolean
  championName: string
  kills: number
  deaths: number
  assists: number
  duration: number
  teamPosition: string
  totalMinionsKilled: number
  /** Monstruos neutrales (jungla). `null` = no registrado (partidas anteriores a dic-2026). */
  neutralMinionsKilled: number | null
  item0: number; item1: number; item2: number
  item3: number; item4: number; item5: number
  /** OBS-05: accesorio. `undefined` = no registrado (partidas anteriores a dic-2026). */
  item6?: number
  killParticipation: number | null
  /** Daño a campeones por minuto. */
  damagePerMinute: number | null
  /** Daño a campeones (no a todas las unidades). */
  damageToChampions: number | null
  /** true: recuperado de daño/min × duración (aproximado), no guardado por Riot. */
  damageToChampionsEstimated: boolean
  /** Daño a TODAS las unidades (campeones, súbditos, monstruos y estructuras). */
  damageTotal: number | null
  damageTaken: number | null
  /** Máximo entre los diez jugadores: referencia de las barras. `null` = sin referencia válida. */
  maxDamageToChampions: number | null
  maxDamageTaken: number | null
  wardsPlaced: number | null
  wardsKilled: number | null
  visionScore: number | null
  /** SoloGae Score del participante en esta partida (informativo). */
  performance: MatchPerformance
  keystoneId: number | null
  gameStartTimestamp: number
  participants: MatchTeamMember[]
}

export interface PlayerAllTimeStats {
  games: number
  wins: number
  losses: number
  avgKills: number
  avgDeaths: number
  avgAssists: number
  avgKda: number
  avgKillParticipation: number | null
  avgDamagePerMinute: number | null
  avgCsPerMinute: number | null
}

export interface PlayerDetail {
  matches: MatchSummary[]
  stats: PlayerAllTimeStats
}

/** OBS-07 — Página del historial completo (/api/player/matches). Solo datos de Neon. */
export interface PlayerMatchesPage {
  matches: MatchSummary[]
  /** Partidas almacenadas del participante dentro del periodo del torneo. */
  total: number
  offset: number
  limit: number
  hasMore: boolean
}
