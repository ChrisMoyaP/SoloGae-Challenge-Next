/**
 * Modelo de los datos ficticios del modo simulación (RF-85).
 * Los campos siguen los nombres de Riot / de la base real (adaptados a camelCase);
 * la capa mock (src/mock/server) los convierte a las filas que devuelve la base.
 */

export type CompetitionStatus = "active" | "withdrawn" | "suspended" | "disqualified"

/** Escenarios que alteran los datos de forma controlada (panel de simulación). */
export type MockOverlay = "kdaTie" | "streakTie" | "constantTie" | "noData"

export interface MockRank {
  tier: string
  rank: string
  lp: number
}

export interface MockParticipant {
  id: string
  gameName: string
  tagLine: string
  alias: string
  twitchUsername: string | null
  /** Ciclo 8: enlace canónico de streaming (Twitch, Kick o YouTube). */
  streamUrl?: string | null
  active: boolean
  region: string
  puuid: string
  competitionStatus: CompetitionStatus
  prizeEligible: boolean
  createdAt: string
  /** Rango al inicio del torneo (null = sin clasificar). */
  startRank: MockRank | null
  /** Victorias/derrotas de la temporada ranked antes del torneo. */
  seasonRecord: { wins: number; losses: number }
  mainRole: string
  mainChampion: string | null
  /** Qué caso de prueba representa (documentación). */
  scenario: string
}

export interface MockRosterEntry {
  puuid: string
  championName: string
  teamId: number
  name: string
}

export interface MockMatchRow {
  matchId: string
  participantId: string
  gameStartTimestamp: number
  gameDuration: number
  queueId: number
  gameMode: string
  championName: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  teamId: number
  teamPosition: string
  totalMinionsKilled: number
  goldEarned: number
  totalDamageDealtToChampions: number
  damagePerMinute: number
  killParticipation: number
  visionScore: number
  keystoneId: number
  /** item0…item6 (item6 = accesorio). */
  items: number[]
  /** Momento en que la ingesta guardó la partida (ISO). Antes de eso no es visible. */
  ingestedAt: string
  /** Rango tras la partida (para la respuesta simulada de league-v4). */
  rankAfter: MockRank | null
  participants: MockRosterEntry[]
  /** Etiquetas descriptivas: remake, perfect, zero, near-midnight, retroactive, duo, duel… */
  tags: string[]
  /** Valores alternativos cuando un escenario está activo. */
  variants?: Partial<Record<MockOverlay, Partial<Pick<MockMatchRow, "win" | "kills" | "deaths" | "assists">>>>
  /** Solo visible con alguno de estos escenarios. */
  onlyIn?: MockOverlay[]
  /** Oculta con alguno de estos escenarios. */
  hiddenIn?: MockOverlay[]
}

export interface MockSnapshot {
  participantId: string
  date: string
  tier: string
  rank: string
  lp: number
  takenAt: string
}

export interface MockStream {
  participantId: string
  /** Canal en su plataforma (login de Twitch, slug de Kick o @handle de YouTube). */
  twitchUsername: string
  /** Ciclo 8: plataforma de la transmisión ficticia (por defecto Twitch). */
  platform?: "twitch" | "kick" | "youtube"
  title: string
  viewers: number
  startedMinutesAgo: number
  initiallyLive: boolean
}

export interface MockSanction {
  id: string
  participantId: string
  kind: "warning" | "suspension" | "prize_forfeit" | "disqualification"
  reason: string
  startsAt: string | null
  endsAt: string | null
}

export interface MockDraw {
  category: string
  eventKey: string
  candidates: { gameName: string; tagLine: string; alias?: string }[]
  winnerGameName: string
  winnerTagLine: string
  method: string
  verification: string
  drawnAt: string
}

export interface MockEvent {
  name: string
  start: string
  end: string
  timeZone: string
  days: number
  entryFeeClp: number
  /** Instante simulado inicial (ISO). */
  defaultSimulatedNow: string
  seed: number
}

export interface MockDataset {
  event: MockEvent
  participants: MockParticipant[]
  matches: MockMatchRow[]
  snapshots: MockSnapshot[]
  streams: MockStream[]
  sanctions: MockSanction[]
  draws: MockDraw[]
}
