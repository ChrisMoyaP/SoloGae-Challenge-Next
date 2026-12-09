/** Estado competitivo administrativo (RF-71). Ver scripts/sql/2026-12-rf71-participant-status.sql. */
export type CompetitionStatus = "active" | "withdrawn" | "suspended" | "disqualified"

/** Mejor campeón de un participante para Especialista (RF-66). */
export interface SpecialistChampion {
  championName: string
  games: number
  wins: number
  losses: number
  /** 0–100, precisión completa. */
  winrate: number
  kda: number
  kills: number
  deaths: number
  assists: number
  perfectGames: number
}

/** RF-116 — Campeón con más partidas que aún no llega al mínimo de Especialista. */
export interface SpecialistPendingInfo {
  championName: string
  games: number
  wins: number
  /** Partidas que faltan con ese campeón para llegar al mínimo (50). */
  remaining: number
}

export interface StreakInfo {
  length: number
  kills: number
  deaths: number
  assists: number
  startTs: number
  endTs: number
  kda: number
  perfectGames: number
  active: boolean
}

/** Estadísticas del torneo por participante (solo partidas válidas: sin remakes ni duplicados). */
export interface PlayerChallengeStats {
  /** "gamename#tagline" en minúsculas: identificador estable (el alias puede repetirse). */
  key: string
  alias: string
  gameName: string
  tagLine: string
  region: string | null
  competitionStatus: CompetitionStatus
  /** false si la administración retiró el derecho a premios (RF-71). */
  prizeEligible: boolean
  /** Marcado como retirado con el indicador histórico (twitch_username = 'RETIRADO'). */
  retiredMarker: boolean
  games: number
  wins: number
  losses: number
  kills: number
  deaths: number
  assists: number
  /** KDA acumulado: (K + A) / máx(1, D). 0 si no hay partidas. */
  kda: number
  perfectGames: number
  /** 0–100; null sin partidas. */
  perfectRate: number | null
  bestStreak: number
  secondStreak: number
  currentStreak: number
  best: StreakInfo | null
  second: StreakInfo | null
  /** RF-116 — Mejor campeón ELEGIBLE (≥ 50 partidas válidas con él); null si ninguno cumple. */
  specialist: SpecialistChampion | null
  /** RF-116 — Si ningún campeón cumple el mínimo: el más cercano (más partidas). */
  specialistPending: SpecialistPendingInfo | null
  /** Días con ≥ 3 partidas válidas (El Constante). */
  constantDays: number
  /** Partidas válidas en la última semana del torneo, hasta ahora (Perseverancia). */
  gamesLastWeek: number
}

export interface ChallengeStanding {
  key: string
  alias: string
  gameName: string
  tagLine: string
  region: string | null
  games: number
  /** Valor principal de la categoría (victorias, KDA, racha, días…). */
  value: number
  /** Posición con empates compartidos (1, 1, 3…) tras aplicar TODOS los desempates. */
  position: number
  gapToLeader: number
  tied: boolean
}

export interface KdaPendingEntry {
  key: string
  alias: string
  games: number
  kda: number
  perfectGames: number
  /** Partidas que faltan para llegar al mínimo (101). */
  remaining: number
}

export interface PrizeDrawRecord {
  category: string
  candidates: { key: string; alias: string }[]
  winnerKey: string
  method: string
  verification: string
  drawnAt: string
}

export interface ChallengesResponse {
  generatedAt: string
  /** Mínimo de partidas válidas para Mejor KDA (101: "más de 100"). */
  kdaMinGames: number
  /** RF-116 — Mínimo de partidas válidas con un mismo campeón para Especialista (50). */
  specialistMinGames: number
  players: PlayerChallengeStats[]
  specialist: ChallengeStanding[]
  streak: ChallengeStanding[]
  kda: ChallengeStanding[]
  /** Con partidas, sin llegar al mínimo de Mejor KDA: pueden ver su rendimiento, no lideran. */
  kdaPending: KdaPendingEntry[]
  /** RF-116 — Con partidas, sin ningún campeón con el mínimo de Especialista. */
  specialistPending: (SpecialistPendingInfo & { key: string; alias: string })[]
  constant: ChallengeStanding[]
  /** Sorteo de El Constante registrado por la administración (null si no hay). */
  constantDraw: PrizeDrawRecord | null
  /** RF-120/RF-122 — Resoluciones administrativas registradas de empates persistentes. */
  resolutions: { champion: PrizeDrawRecord | null; perseverance: PrizeDrawRecord | null }
  /** Días del torneo (para porcentajes de constancia). */
  constantDays: { elapsed: number; remaining: number; total: number }
}
