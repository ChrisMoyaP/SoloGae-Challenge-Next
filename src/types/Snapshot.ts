export interface SnapshotPoint {
  date: string
  tier: string
  rank: string
  lp: number
  rankValue: number
}

export interface PlayerSnapshots {
  alias: string
  snapshots: SnapshotPoint[]
}

/** Captura de rango de una franja de 30 min (rank_snapshot_captures). */
export interface IntradayPoint {
  /** Inicio de la franja (ISO, UTC). */
  slot: string
  /** Momento en que se obtuvo el dato de Riot (puede ser anterior a la franja si se reutilizó). */
  capturedAt: string
  tier: string
  rank: string
  lp: number
  rankValue: number
}

export interface PlayerIntraday {
  alias: string
  points: IntradayPoint[]
}

/** Respuesta de /api/snapshots/intraday. Solo datos almacenados; no consulta Riot. */
export interface IntradaySnapshotsResponse {
  hours: number
  from: string
  to: string
  players: PlayerIntraday[]
}
