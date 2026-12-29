export interface ChampionStanding {
  position: number
  alias: string
  gameName: string
  tagLine: string
  games: number
  wins: number
  kda: number
}

/** Detalle por campeón de un participante en el torneo (/api/player/champions). `null` = dato no guardado. */
export interface ChampionStats {
  championName: string
  csPerMinute: number | null
  goldPerMinute: number | null
  pentaKills: number | null
  /** Hay partidas guardadas antes de registrar los pentakills: el total puede quedar corto. */
  pentaKillsPartial: boolean
  /** Puesto entre los participantes que jugaron ese campeón (criterio de Especialista). */
  position: number | null
  players: number
  /** Todos los que jugaron ese campeón, por puesto (incluye al propio participante). */
  standings: ChampionStanding[]
}
