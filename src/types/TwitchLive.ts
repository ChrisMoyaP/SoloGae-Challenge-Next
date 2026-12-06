/** Estado del chequeo de transmisiones (RF-73). Distingue "nadie en directo" de "no se pudo comprobar". */
export type TwitchLiveStatus = "ok" | "error" | "unconfigured"

export interface LiveStream {
  /** Login de Twitch (minúsculas, validado). */
  username: string
  alias: string
  gameName: string | null
  tagLine: string | null
  /** Miniatura 440x248 (compatibilidad con el panel de streams existente). */
  thumbnailUrl: string
  title: string
  viewers: number
  /** Inicio de la transmisión (ISO 8601) o null. */
  startedAt: string | null
  avatarUrl: string | null
}

export interface TwitchLiveResponse {
  status: TwitchLiveStatus
  /** Momento del chequeo (ms). */
  checkedAt: number
  streamers: LiveStream[]
}
