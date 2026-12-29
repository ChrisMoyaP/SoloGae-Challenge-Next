import type { StreamPlatform } from "@/lib/streams/streamUrl"

export type { StreamPlatform }

/** Estado del chequeo de transmisiones (RF-73). Distingue "nadie en directo" de "no se pudo comprobar". */
/**
 * RF-101: "unverified" solo en DEMO, cuando no se pudo consultar Helix: se muestra el canal de la
 * demo sin afirmar que está en directo.
 */
export type TwitchLiveStatus = "ok" | "error" | "unconfigured" | "unverified"

/** Estado de la consulta de cada plataforma (Ciclo 8): un fallo de una no afecta a las demás. */
export type PlatformCheckStatus = "ok" | "error" | "unconfigured"

export interface LiveStream {
  /** Ciclo 8: identificador único en la interfaz (`plataforma:canal`). */
  key: string
  platform: StreamPlatform
  /**
   * Canal en su plataforma: login de Twitch, slug de Kick o "@handle"/id de YouTube. Se conserva el
   * nombre `username` por compatibilidad con la interfaz anterior (solo Twitch).
   */
  username: string
  /** Enlace canónico del canal (para "Abrir en …"). */
  channelUrl: string
  /** YouTube: id del video en directo (lo exige el reproductor embebido). null en otras plataformas. */
  videoId: string | null
  alias: string
  gameName: string | null
  tagLine: string | null
  /** Miniatura (si la plataforma la ofrece); cadena vacía si no hay. */
  thumbnailUrl: string
  title: string
  /** Espectadores; null si la plataforma no los informa. */
  viewers: number | null
  /** Inicio de la transmisión (ISO 8601) o null. */
  startedAt: string | null
  avatarUrl: string | null
}

export interface TwitchLiveResponse {
  status: TwitchLiveStatus
  /** Momento del chequeo (ms). */
  checkedAt: number
  streamers: LiveStream[]
  /** Ciclo 8: estado por plataforma consultada (omitida si ningún participante la usa). */
  platforms?: Partial<Record<StreamPlatform, PlatformCheckStatus>>
}
