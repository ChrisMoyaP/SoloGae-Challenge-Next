export const RECORD_IDS = ["kills", "assists", "damage", "cs_per_min", "duration"] as const
export type RecordId = (typeof RECORD_IDS)[number]

/** Mejor marca de un participante en una sola partida del torneo (/api/player/records). */
export interface PlayerRecord {
  id: RecordId
  /** `duration` en segundos. */
  value: number
  championName: string
  /** Inicio de la partida (ms UTC). */
  ts: number
  /** Puesto entre las mejores marcas de cada participante; los empates lo comparten. */
  position: number
  players: number
}
