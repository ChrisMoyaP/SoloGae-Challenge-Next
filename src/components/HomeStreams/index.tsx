"use client"

import { Skeleton, useLoading } from "@/components/Skeleton"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import FallbackImage from "@/components/FallbackImage"
import { useTwitchLiveQuery } from "@/hooks/useSharedQueries"
import {
  embedUrlFor,
  formatLiveDuration,
  formatViewers,
  resolveSelectedStream,
  twitchParentDomains,
} from "@/lib/twitch/liveStreams"
import { buildPlayerUrl } from "@/utils/playerUrl"
import SleepingTv from "./SleepingTv"
import PlatformIcon from "@/components/Multistream/PlatformIcon"
import { PLATFORM_LABEL } from "@/lib/streams/streamUrl"
import { STREAMS_EMPTY_TEXT, STREAMS_EMPTY_TITLE, STREAMS_ERROR_TEXT } from "./texts"
import "./styles.css"
import { RealStreamNotice } from "@/components/DataSourceNotice"
import { DATA_SOURCE_NOTICES } from "@/constants/dataSource"

export { STREAMS_EMPTY_TEXT, STREAMS_EMPTY_TITLE, STREAMS_ERROR_TEXT }

/** Icono "expandir" (Modo Cine). */
function ExpandIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * RF-73 / RF-74 — Transmisiones en directo en el banner de Inicio.
 * Escritorio: reproductor (~60 %) · lista en directo (~15 %) · información (~25 %).
 * Un único reproductor oficial de Twitch (silenciado); cambiar de stream solo cambia el
 * canal del iframe, sin recargar la página.
 *
 * Ciclo 8 — Twitch, Kick y YouTube en una sola lista. El botón «Modo Cine» (antes RF-132, que
 * ampliaba el reproductor en la misma página) abre la página Multistream con el stream que se
 * estaba viendo como principal. Sin streams no hay botón.
 */
export default function HomeStreams() {
  const live = useTwitchLiveQuery()
  const loading = useLoading(live.isPending)
  const [selected, setSelected] = useState<string | null>(null)
  const [host, setHost] = useState<string | null>(null)
  const [nowMs, setNowMs] = useState<number | null>(null)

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
  const failed = live.isError || live.data?.status === "error"
  // RF-101 (DEMO): canal mostrado sin poder comprobar si está en directo.
  const unverified = live.data?.status === "unverified"
  const parents = useMemo(
    () => (host ? twitchParentDomains(host, process.env.NEXT_PUBLIC_TWITCH_PARENT_DOMAINS) : []),
    [host],
  )

  if (loading) {
    return (
      <div className="hs-placeholder" data-testid="home-streams" data-state="loading">
        <Skeleton height="180px" />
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
      className="hs"
      data-testid="home-streams"
      data-state={unverified ? "unverified" : "live"}
      data-count={streams.length}
      data-mode="normal"
    >
      <div className="hs-player">
        {parents.length > 0 && (
          <iframe
            key="twitch-player"
            src={embedUrlFor(current, parents)}
            title={unverified ? `Canal de Twitch de ${current.alias}` : `Transmisión en directo de ${current.alias} en ${PLATFORM_LABEL[current.platform]}`}
            allow="autoplay; fullscreen"
            allowFullScreen
            className="hs-iframe"
            data-channel={current.username}
            data-platform={current.platform}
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
            <li key={s.key}>
              <button
                type="button"
                className="hs-item"
                aria-pressed={s.key === current.key}
                onClick={() => setSelected(s.key)}
                title={`Ver a ${s.alias}`}
              >
                {s.avatarUrl || s.thumbnailUrl ? (
                  <FallbackImage src={(s.avatarUrl || s.thumbnailUrl)!} alt="" className="hs-avatar" />
                ) : (
                  <span className="hs-avatar hs-avatar-initial" aria-hidden="true">{s.alias.charAt(0).toUpperCase()}</span>
                )}
                <span className="hs-item-text">
                  <span className="hs-item-name">{s.alias}</span>
                  <span className="hs-item-viewers">
                    <PlatformIcon platform={s.platform} size={12} />{" "}
                    {unverified ? "Canal de Twitch" : s.viewers === null ? PLATFORM_LABEL[s.platform] : `${formatViewers(s.viewers)} espectadores`}
                  </span>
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
              <dd>{current.viewers === null ? "—" : formatViewers(current.viewers)}</dd>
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
          <a href={current.channelUrl} target="_blank" rel="noopener noreferrer" className="sg-btn-ghost">
            Abrir en {PLATFORM_LABEL[current.platform]} ↗
          </a>
        </div>
        {failed && <p className="hs-stale">{STREAMS_ERROR_TEXT} Se muestran los últimos datos disponibles.</p>}
      </aside>

      {/* Ciclo 8: «Modo Cine» abre Multistream con este stream como principal. */}
      <Link
        href={`/multistream?principal=${encodeURIComponent(current.key)}`}
        className="hs-mode-btn hs-mode-cinema"
        aria-label={`Modo cine: abrir Multistream con ${current.alias} como principal`}
        data-testid="hs-cinema-mode"
      >
        <ExpandIcon /> Modo Cine
      </Link>
    </div>
  )
}
