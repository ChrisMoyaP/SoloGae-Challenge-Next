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
  item0: number; item1: number; item2: number
  item3: number; item4: number; item5: number
  /** OBS-05: accesorio. Solo lo entrega la fuente Riot (/api/player); Neon aún no lo guarda. */
  item6?: number
  killParticipation: number | null
  damagePerMinute: number | null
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
