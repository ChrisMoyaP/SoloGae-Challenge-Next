"use client"

import { useEffect, useId, useRef, useState } from "react"
import { loadTwitchEmbed, type TwitchPlayerApi } from "@/lib/streams/twitchEmbed"

/**
 * Ciclo 8 (RF-MS-10) — Reproductor interactivo oficial de Twitch (`Twitch.Player`), que permite controlar
 * el audio desde la página (setMuted/getMuted/setVolume). Si el script oficial no carga, se usa el
 * iframe oficial (`fallbackSrc`) y el audio queda en el control nativo del reproductor.
 */
export default function TwitchPlayer({
  channel,
  parents,
  title,
  fallbackSrc,
  onReady,
}: {
  channel: string
  parents: string[]
  title: string
  fallbackSrc: string
  onReady: (player: TwitchPlayerApi | null) => void
}) {
  const id = `ms-tw-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`
  const [failed, setFailed] = useState(false)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  // Se crea una sola vez por montaje: las props posteriores no recrean el reproductor.
  const init = useRef({ channel, parents })

  useEffect(() => {
    let cancelled = false
    const host = document.getElementById(id)
    loadTwitchEmbed()
      .then((Twitch) => {
        if (cancelled || !host) return
        const player = new Twitch.Player(id, {
          channel: init.current.channel,
          parent: init.current.parents,
          width: "100%",
          height: "100%",
          muted: true,
          autoplay: true,
        })
        player.addEventListener(Twitch.Player.READY, () => {
          if (!cancelled) onReadyRef.current(player)
        })
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      onReadyRef.current(null)
      if (host) host.replaceChildren()
    }
  }, [id])

  if (failed) {
    return (
      <iframe
        src={fallbackSrc}
        title={title}
        allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
        allowFullScreen
        className="ms-iframe"
        data-channel={channel}
      />
    )
  }
  return <div id={id} className="ms-iframe ms-twitch-host" data-channel={channel} role="region" aria-label={title} />
}
