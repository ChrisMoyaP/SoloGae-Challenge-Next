import type { StoredTeamMember } from "@/lib/publicDto"

/** Cómo terminó la partida para el participante, según Riot. `null` = Riot no lo informó. */
export interface MatchEndContext {
  surrender: boolean | null
  /** Remake votado al inicio. */
  earlySurrender: boolean | null
  /** El participante estuvo AFK. */
  ownAfk: boolean | null
  /** Otro jugador de su equipo estuvo AFK. */
  teammateAfk: boolean | null
  /** Terminada por conducta grave detectada por Riot en su equipo, y si la causó el participante. */
  teamGriefEnd: boolean | null
  ownGriefEnd: boolean | null
}

/** Fila lista para insertar en match_participants (ya validada). */
export interface ValidatedMatchRow {
  matchId: string
  gameStartTimestamp: number
  gameDuration: number
  championName: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  teamId: number
  teamPosition: string
  totalMinionsKilled: number
  killParticipation: number | null
  damagePerMinute: number | null
  keystoneId: number | null
  items: [number, number, number, number, number, number]
  endContext: MatchEndContext
  participantsJson: (StoredTeamMember & { puuid: string })[]
}

/** Motivos de rechazo permanente: la partida nunca se insertará. */
export type MatchRejectReason =
  | "invalid_structure"
  | "wrong_queue"
  | "out_of_window"
  | "participant_missing"

export type MatchValidationResult =
  | { ok: true; row: ValidatedMatchRow }
  | { ok: false; reason: MatchRejectReason }

export interface IngestReport {
  status: "ok" | "skipped"
  phase: "before" | "active" | "finished"
  event: { name: string; start: string; end: string }
  /** Ventana efectivamente consultada a Riot (epoch segundos). */
  window: { startTime: number; endTime: number } | null
  participants: {
    total: number
    processed: number
    failed: number
    /** Participantes cuyo listado no alcanzó a revisarse (deadline). */
    pending: string[]
  }
  matches: {
    listed: number
    alreadyStored: number
    /** Ciclo 9: partidas omitidas por INGEST_MAX_NEW_MATCHES (solo la revisión local lo usa). */
    beyondCap?: number
    inserted: number
    duplicatesSkipped: number
    rejected: Record<MatchRejectReason, number>
    recoverableFailures: number
    /** Partidas faltantes que quedaron para la siguiente ejecución (deadline). */
    pending: number
  }
  incomplete: boolean
  durationMs: number
  /** Ciclo 9: solicitudes a Riot de la ejecución (total y por host). */
  riot?: { requests: number; byHost?: Record<string, number>; retries429: number; retriesServer: number; timeouts: number }
  /** Ciclo 9: detección en vivo (spectator), listados y actualizaciones de rango. */
  live?: { checked: number; inGame: number; listed: number; ranksRefreshed: number; skippedListing: number }
  errors: string[]
  /** RF-75: registro de sincronización por participante (table_missing = migración sin aplicar). */
  syncStatus?: "recorded" | "table_missing" | "error" | "empty"
  message?: string
  /** RF-C7-06: ejecución abortada porque Riot rechazó la clave (401/403). */
  aborted?: "riot_key_invalid"
}
