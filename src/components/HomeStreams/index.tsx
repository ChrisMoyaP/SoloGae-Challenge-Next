"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import FallbackImage from "@/components/FallbackImage"
import { useTwitchLiveQuery } from "@/hooks/useSharedQueries"
import {
  streamEmbedUrl,
  formatLiveDuration,
  formatViewers,
  resolveSelectedStream,
  twitchParentDomains,
} from "@/lib/twitch/liveStreams"
import { buildPlayerUrl } from "@/utils/playerUrl"
import SleepingTv from "./SleepingTv"
import "./styles.css"
import { RealStreamNotice } from "@/components/DataSourceNotice"
import { DATA_SOURCE_NOTICES } from "@/constants/dataSource"

export const STREAMS_EMPTY_TITLE = "No hay participantes en directo"
export const STREAMS_EMPTY_TEXT = "Cuando un participante comience a transmitir, podrás ver su stream aquí."
export const STREAMS_ERROR_TEXT = "No se pudo comprobar el estado de los streams."

/** Icono "expandir" (Modo Cine). */
function ExpandIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Icono "contraer" (Modo Normal). */
function ContractIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * RF-73 / RF-74 — Transmisiones en directo en el banner de Inicio.
 * Escritorio: reproductor (~60 %) · lista en directo (~15 %) · información (~25 %).
 * Un único reproductor oficial de Twitch (silenciado); cambiar de stream solo cambia el
 * canal del iframe, sin recargar la página.
 *
 * RF-132 — Modo Cine: el MISMO iframe pasa a ancho completo (16:9) y la lista y la información
 * quedan debajo, en horizontal. Es solo un cambio de clases CSS sobre el mismo árbol: el
 * reproductor no se vuelve a montar ni se hacen consultas adicionales a Twitch. Sin streams
 * no hay botones, y si termina el último stream se vuelve al modo normal.
 */
export default function HomeStreams() {
  const live = useTwitchLiveQuery()
  const [selected, setSelected] = useState<string | null>(null)
  const [host, setHost] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState<number | null>(null)
  const [cinema, setCinema] = useState(false)
  /** Mueve el foco al botón opuesto solo cuando el cambio lo hizo la persona (accesibilidad). */
  const focusToggle = useRef(false)
  const cinemaBtn = useRef<HTMLButtonElement>(null)
  const normalBtn = useRef<HTMLButtonElement>(null)

  // Valores de navegador fijados al montar (evita diferencias entre servidor y cliente).
  useEffect(() => {
    setHost(window.location.hostname)
    setNowMs(Date.now())
  }, [])
  useEffect(() => {
    if (live.dataUpdatedAt) setNowMs(Date.now())
  }, [live.dataUpdatedAt])

  const streams = useMemo(() => live.data?.streamers ?? [], [live.data])
  const current = resolveSelectedStream(streams, selected)
  const hasCurrent = current !== null

  // Sin streams (terminó el último): se vuelve al modo normal.
  useEffect(() => {
    if (!hasCurrent) setCinema(false)
  }, [hasCurrent])
  useEffect(() => {
    if (!focusToggle.current) return
    focusToggle.current = false
    ;(cinema ? normalBtn : cinemaBtn).current?.focus()
  }, [cinema])
  const toggleCinema = (on: boolean) => {
    focusToggle.current = true
    setCinema(on)
  }
  const failed = live.isError || live.data?.status === "error"
  // RF-101 (DEMO): canal mostrado sin poder comprobar si está en directo.
  const unverified = live.data?.status === "unverified"
  const parents = useMemo(
    () => (host ? twitchParentDomains(host, process.env.NEXT_PUBLIC_TWITCH_PARENT_DOMAINS) : []),
    [host],
  )

  if (live.isPending) {
    return (
      <div className="hs hs-state" data-testid="home-streams" data-state="loading" aria-busy="true">
        <p className="hs-state-text">Comprobando transmisiones…</p>
      </div>
    )
  }

  // Si una actualización falla pero ya había datos, se conservan los últimos streams conocidos.
  if (!current) {
    return (
      <div className="hs hs-state" data-testid="home-streams" data-state={failed ? "error" : "empty"} role="status">
        <SleepingTv className="hs-tv" />
        <div className="hs-state-copy">
          {failed ? (
            <>
              <h2 className="hs-state-title">{STREAMS_ERROR_TEXT}</h2>
              <p className="hs-state-text">Volveremos a intentarlo automáticamente en unos instantes.</p>
            </>
          ) : (
            <>
              <h2 className="hs-state-title">{STREAMS_EMPTY_TITLE}</h2>
              <p className="hs-state-text">{STREAMS_EMPTY_TEXT}</p>
            </>
          )}
        </div>
      </div>
    )
  }

  const duration = nowMs !== null ? formatLiveDuration(current.startedAt, nowMs) : null

  return (
    <div
      className={cinema ? "hs hs-cinema" : "hs"}
      data-testid="home-streams"
      data-state={unverified ? "unverified" : "live"}
      data-count={streams.length}
      data-mode={cinema ? "cinema" : "normal"}
    >
      <div className="hs-player">
        {parents.length > 0 && (
          <iframe
            key="twitch-player"
            src={streamEmbedUrl(current.username, parents)}
            title={unverified ? `Canal de Twitch de ${current.alias}` : `Transmisión en directo de ${current.alias}`}
            allow="autoplay; fullscreen"
            allowFullScreen
            className="hs-iframe"
            data-channel={current.username}
          />
        )}
        <RealStreamNotice show={DATA_SOURCE_NOTICES.realStreamWithSimulatedStats} className="hs-source-notice" />
      </div>

      <nav className="hs-list" aria-label={unverified ? "Canales de participantes" : "Participantes en directo"}>
        <p className="hs-list-head">
          {unverified ? "Canales" : <><span className="hs-dot" aria-hidden="true" /> En directo</>} <strong>{streams.length}</strong>
        </p>
        <ul>
          {streams.map((s) => (
            <li key={s.username}>
              <button
                type="button"
                className="hs-item"
                aria-pressed={s.username === current.username}
                onClick={() => setSelected(s.username)}
                title={`Ver a ${s.alias}`}
              >
                {s.avatarUrl || s.thumbnailUrl ? (
                  <FallbackImage src={(s.avatarUrl || s.thumbnailUrl)!} alt="" className="hs-avatar" />
                ) : (
                  <span className="hs-avatar hs-avatar-initial" aria-hidden="true">{s.alias.charAt(0).toUpperCase()}</span>
                )}
                <span className="hs-item-text">
                  <span className="hs-item-name">{s.alias}</span>
                  <span className="hs-item-viewers">{unverified ? "Canal de Twitch" : `${formatViewers(s.viewers)} espectadores`}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <aside className="hs-info" aria-label="Información del stream">
        {unverified ? (
          <span className="hs-live-badge hs-live-badge--unverified" data-testid="stream-unverified">Canal de Twitch · estado no verificado</span>
        ) : (
          <span className="hs-live-badge">● EN DIRECTO</span>
        )}
        <h2 className="hs-info-name">{current.alias}</h2>
        {current.title && <p className="hs-info-title">{current.title}</p>}
        {unverified && <p className="hs-info-title">Si el canal no está transmitiendo, el reproductor de Twitch lo indicará. Usa el control de volumen del reproductor para activar el audio.</p>}
        {!unverified && (
          <dl className="hs-info-stats">
            <div>
              <dt>Espectadores</dt>
              <dd>{formatViewers(current.viewers)}</dd>
            </div>
            {duration && (
              <div>
                <dt>En directo hace</dt>
                <dd>{duration}</dd>
              </div>
            )}
          </dl>
        )}
        <div className="hs-info-actions">
          {current.gameName && current.tagLine && (
            <Link href={buildPlayerUrl(current.gameName, current.tagLine)} className="sg-btn-ghost">
              Ver perfil →
            </Link>
          )}
          <a
            href={`https://www.twitch.tv/${current.username}`}
            target="_blank"
            rel="noopener noreferrer"
            className="sg-btn-ghost"
          >
            Abrir en Twitch ↗
          </a>
        </div>
        {failed && <p className="hs-stale">{STREAMS_ERROR_TEXT} Se muestran los últimos datos disponibles.</p>}
      </aside>

      {/* Los botones van después del reproductor para no alterar su posición en el árbol. */}
      {cinema ? (
        <button
          ref={normalBtn}
          type="button"
          className="hs-mode-btn hs-mode-normal"
          onClick={() => toggleCinema(false)}
          aria-label="Volver al modo normal"
          data-testid="hs-normal-mode"
        >
          <ContractIcon /> Modo Normal
        </button>
      ) : (
        <button
          ref={cinemaBtn}
          type="button"
          className="hs-mode-btn hs-mode-cinema"
          onClick={() => toggleCinema(true)}
          aria-label="Activar modo cine: reproductor a ancho completo"
          data-testid="hs-cinema-mode"
        >
          <ExpandIcon /> Modo Cine
        </button>
      )}
    </div>
  )
}
