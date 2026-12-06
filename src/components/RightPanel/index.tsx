"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useTwitchLiveQuery } from "@/hooks/useSharedQueries"
import { buildTwitchEmbedUrl, twitchParentDomains } from "@/lib/twitch/liveStreams"
import FallbackImage from "@/components/FallbackImage"
import "./styles.css"

/** Panel de streams (Navbar y /live). RF-73: usa la consulta compartida de transmisiones. */
export default function RightPanel() {
  const live = useTwitchLiveQuery()
  const streamers = live.data?.streamers ?? []
  const [watching, setWatching] = useState<string | null>(null)

  useEffect(() => {
    if (!watching) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setWatching(null)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [watching])

  const hostname =
    typeof window !== "undefined" ? window.location.hostname : "localhost"
  const parents = twitchParentDomains(hostname, process.env.NEXT_PUBLIC_TWITCH_PARENT_DOMAINS)

  const visible = streamers.slice(0, 8)

  if (visible.length === 0) {
    return (
      <div className="right-panel">
        <span className="streams-empty">
          {live.data?.status === "error" || live.isError
            ? "No se pudo comprobar el estado de los streams."
            : "No hay jugadores transmitiendo en Twitch en este momento."}
        </span>
      </div>
    )
  }

  return (
    <>
      <div className="right-panel">
        <div className="streams-grid">
          {visible.map((s) => (
            <button
              key={s.username}
              type="button"
              className="stream-card"
              onClick={() => setWatching(s.username)}
              aria-label={`Ver stream de ${s.alias}`}
            >
              <div className="stream-thumb-wrapper">
                <FallbackImage
                  src={s.thumbnailUrl}
                  alt={s.alias}
                  className="stream-thumb"
                />
                <span className="stream-live-badge">● EN VIVO</span>
              </div>
              <div className="stream-name">{s.alias}</div>
            </button>
          ))}
        </div>
      </div>

      {watching &&
        createPortal(
          <div
            className="stream-modal-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={() => setWatching(null)}
          >
            <div className="stream-modal" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="stream-modal-close"
                onClick={() => setWatching(null)}
                aria-label="Cerrar stream"
              >
                ✕
              </button>
              <iframe
                src={buildTwitchEmbedUrl(watching, parents)}
                allow="autoplay; fullscreen"
                allowFullScreen
                className="stream-modal-iframe"
                title={`Stream de ${watching}`}
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
