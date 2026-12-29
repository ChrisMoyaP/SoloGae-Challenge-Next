/**
 * Ciclo 8 (RF-MS-10) — Reproductor interactivo oficial de Twitch (https://dev.twitch.tv/docs/embed/video-and-clips).
 * Se carga una sola vez `https://player.twitch.tv/js/embed/v1.js`; permite controlar el audio de cada
 * reproductor con setMuted/getMuted/setVolume. Si el script no carga, se usa el iframe oficial.
 */
export const TWITCH_EMBED_SCRIPT = "https://player.twitch.tv/js/embed/v1.js"

export interface TwitchPlayerApi {
  setMuted(muted: boolean): void
  getMuted(): boolean
  setVolume(volume: number): void
  getVolume(): number
  addEventListener(event: string, cb: () => void): void
}

export interface TwitchPlayerOptions {
  channel: string
  parent: string[]
  width: string | number
  height: string | number
  muted: boolean
  autoplay: boolean
}

interface TwitchNamespace {
  Player: (new (elementId: string, options: TwitchPlayerOptions) => TwitchPlayerApi) & { READY: string }
}

let loading: Promise<TwitchNamespace> | null = null

export function loadTwitchEmbed(timeoutMs = 10_000): Promise<TwitchNamespace> {
  const w = window as unknown as { Twitch?: TwitchNamespace }
  if (w.Twitch?.Player) return Promise.resolve(w.Twitch)
  loading ??= new Promise<TwitchNamespace>((resolve, reject) => {
    const script = document.createElement("script")
    script.src = TWITCH_EMBED_SCRIPT
    script.async = true
    const timer = setTimeout(() => fail(new Error("Twitch embed: tiempo agotado")), timeoutMs)
    function fail(err: Error) {
      clearTimeout(timer)
      loading = null
      script.remove()
      reject(err)
    }
    script.onload = () => {
      clearTimeout(timer)
      if (w.Twitch?.Player) resolve(w.Twitch)
      else fail(new Error("Twitch embed: API no disponible"))
    }
    script.onerror = () => fail(new Error("Twitch embed: no se pudo cargar"))
    document.head.appendChild(script)
  })
  return loading
}
