"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import FallbackImage from "@/components/FallbackImage"
import SleepingTv from "@/components/HomeStreams/SleepingTv"
import { STREAMS_EMPTY_TITLE, STREAMS_ERROR_TEXT } from "@/components/HomeStreams/texts"
import { useTwitchLiveQuery } from "@/hooks/useSharedQueries"
import { embedUrlFor, formatViewers, twitchParentDomains } from "@/lib/twitch/liveStreams"
import { PLATFORM_LABEL } from "@/lib/streams/streamUrl"
import {
  LAYOUT_LABEL,
  MULTISTREAM_LAYOUTS,
  initialSelection,
  planLayout,
  reconcileSelection,
  type MultistreamLayout,
} from "@/lib/streams/multistreamLayout"
import type { LiveStream } from "@/types/TwitchLive"
import PlatformIcon from "./PlatformIcon"
import TwitchPlayer from "./TwitchPlayer"
import type { TwitchPlayerApi } from "@/lib/streams/twitchEmbed"
import "./styles.css"

/** Transmisiones que se cargan al entrar: el principal y hasta completar 4 (cuidado de CPU y ancho de banda). */
export const INITIAL_SELECTED = 4
/** Máximo de reproductores simultáneos (RF-MS-15). */
export const MAX_SELECTED = 9

export const MS_NONE_SELECTED_TITLE = "No hay transmisiones seleccionadas"
export const MS_NONE_SELECTED_TEXT = "Elige una o más transmisiones en «Directos» para verlas aquí."
export const msLimitText = (max: number) => `Máximo ${max} transmisiones simultáneas. Quita una para agregar otra.`
export const MS_NO_LIVE_TEXT = "Cuando un participante comience a transmitir, aparecerá en «Directos»."

const NARROW_QUERY = "(max-width: 760px)"
/** Margen inferior bajo el escenario (px) al calcular el alto disponible. */
const STAGE_BOTTOM_MARGIN = 12

/** Modo limpio: preferencia guardada en este navegador e inactividad (ms) tras la que se ocultan las barras. */
export const CLEAN_MODE_KEY = "sologae-multistream-modo-limpio"
export const BARS_IDLE_MS = 3000

/** Control de audio por reproductor (YouTube y simulación: postMessage; Twitch: API JavaScript oficial). */
interface AudioControl {
  setMuted(muted: boolean): void
}

function LayoutIcon({ layout }: { layout: MultistreamLayout }) {
  const r = { fill: "currentColor", rx: 1 }
  return (
    <svg viewBox="0 0 24 16" width="22" height="15" aria-hidden="true" focusable="false">
      {layout === "grid" && (<><rect x="1" y="1" width="10" height="6.5" {...r} /><rect x="13" y="1" width="10" height="6.5" {...r} /><rect x="1" y="8.5" width="10" height="6.5" {...r} /><rect x="13" y="8.5" width="10" height="6.5" {...r} /></>)}
      {layout === "side" && (<><rect x="1" y="1" width="15" height="14" {...r} /><rect x="17.5" y="1" width="5.5" height="4" {...r} /><rect x="17.5" y="6" width="5.5" height="4" {...r} /><rect x="17.5" y="11" width="5.5" height="4" {...r} /></>)}
      {layout === "bottom" && (<><rect x="1" y="1" width="22" height="9.5" {...r} /><rect x="1" y="11.5" width="6.7" height="3.5" {...r} /><rect x="8.65" y="11.5" width="6.7" height="3.5" {...r} /><rect x="16.3" y="11.5" width="6.7" height="3.5" {...r} /></>)}
    </svg>
  )
}

/**
 * Ciclo 8 (RF-MS-01…16) — Página Multistream: varias transmisiones de Twitch, Kick y YouTube a la vez.
 * - Solo se montan los reproductores seleccionados; al desmarcar uno, su iframe se elimina.
 * - Cambiar de distribución o de principal solo cambia la posición calculada de cada reproductor: no se
 *   vuelven a montar (el orden en el DOM es el de selección y su `src` queda fijo mientras se vea).
 * - Las transmisiones nuevas aparecen en «Directos» sin cargarse; las que terminan se retiran.
 */
export default function Multistream({ initialPrimary }: { initialPrimary: string | null }) {
  const router = useRouter()
  const live = useTwitchLiveQuery()
  const [selected, setSelected] = useState<string[]>([])
  const [primary, setPrimary] = useState<string | null>(null)
  const [layout, setLayout] = useState<MultistreamLayout>("side")
  const [initialized, setInitialized] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const [host, setHost] = useState<string | null>(null)
  const [unmuted, setUnmuted] = useState<Record<string, boolean>>({})
  const [fullscreen, setFullscreen] = useState(false)
  const [canFullscreen, setCanFullscreen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const pickerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const frames = useRef(new Map<string, HTMLIFrameElement>())
  const twitchPlayers = useRef(new Map<string, TwitchPlayerApi>())
  const [twitchReady, setTwitchReady] = useState<Record<string, boolean>>({})
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [limitHit, setLimitHit] = useState(false)
  const [clean, setClean] = useState(false)
  /** Barras visibles en modo limpio: todas, la de un reproductor o ninguna. */
  const [shownBars, setShownBars] = useState<"all" | { key: string } | null>("all")
  const barsTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** `src` fijado al montar cada reproductor: las actualizaciones de datos no lo recargan. */
  const srcByKey = useRef(new Map<string, string>())

  const streams = useMemo(() => live.data?.streamers ?? [], [live.data])
  const byKey = useMemo(() => new Map(streams.map((s) => [s.key, s])), [streams])
  const liveKeys = useMemo(() => streams.map((s) => s.key), [streams])
  const liveSignature = liveKeys.join("|")
  const failed = live.isError || live.data?.status === "error"
  const platformErrors = Object.entries(live.data?.platforms ?? {}).filter(([, v]) => v === "error").map(([p]) => PLATFORM_LABEL[p as LiveStream["platform"]])

  useEffect(() => {
    setHost(window.location.hostname)
    setCanFullscreen(Boolean(document.fullscreenEnabled))
    const mq = window.matchMedia(NARROW_QUERY)
    const update = () => setNarrow(mq.matches)
    update()
    mq.addEventListener("change", update)
    const onFs = () => setFullscreen(document.fullscreenElement === rootRef.current)
    document.addEventListener("fullscreenchange", onFs)
    return () => {
      mq.removeEventListener("change", update)
      document.removeEventListener("fullscreenchange", onFs)
    }
  }, [])

  const revealBars = useCallback((target: "all" | { key: string }) => {
    setShownBars(target)
    clearTimeout(barsTimer.current)
    barsTimer.current = setTimeout(() => setShownBars(null), BARS_IDLE_MS)
  }, [])

  useEffect(() => {
    try {
      if (window.localStorage.getItem(CLEAN_MODE_KEY) !== "1") return
      setClean(true)
      revealBars("all")
    } catch {
      // Almacenamiento bloqueado: el modo limpio funciona sin recordarse.
    }
  }, [revealBars])

  // Modo limpio: al entrar, las barras se ven unos segundos; cualquier tecla las recupera. Los eventos
  // dentro de los iframes no llegan a la página: el cursor se detecta en `.ms-bar-zone`.
  useEffect(() => {
    if (!clean) return
    const onKey = () => revealBars("all")
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("keydown", onKey)
      clearTimeout(barsTimer.current)
    }
  }, [clean, revealBars])

  // Selección inicial (principal = el que se veía en Inicio) y sincronización con los directos.
  useEffect(() => {
    if (!live.data) return
    const keys = liveSignature ? liveSignature.split("|") : []
    if (!initialized) {
      const init = initialSelection(keys, initialPrimary, INITIAL_SELECTED)
      setSelected(init.selected)
      setPrimary(init.primary)
      setInitialized(true)
      return
    }
    setSelected((prevSel) => {
      const next = reconcileSelection(prevSel, null, keys).selected
      return next.length === prevSel.length ? prevSel : next
    })
  }, [live.data, liveSignature, initialized, initialPrimary])

  // El principal siempre es una transmisión seleccionada.
  useEffect(() => {
    if (!primary || !selected.includes(primary)) setPrimary(selected[0] ?? null)
    for (const key of [...srcByKey.current.keys()]) if (!selected.includes(key)) srcByKey.current.delete(key)
  }, [selected, primary])

  // Cerrar el selector con Escape o al hacer clic fuera.
  useEffect(() => {
    if (!pickerOpen) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPickerOpen(false)
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("mousedown", onDown)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("mousedown", onDown)
    }
  }, [pickerOpen])

  const parents = useMemo(() => (host ? twitchParentDomains(host, process.env.NEXT_PUBLIC_TWITCH_PARENT_DOMAINS) : []), [host])
  const srcFor = useCallback(
    (s: LiveStream) => {
      const cached = srcByKey.current.get(s.key)
      if (cached !== undefined) return cached
      const src = embedUrlFor(s, parents)
      srcByKey.current.set(s.key, src)
      return src
    },
    [parents],
  )

  const visible = selected.filter((k) => byKey.has(k))

  const hasTiles = visible.length > 0
  const noticeCount = platformErrors.length
  // Espacio disponible: ancho del escenario y alto de la ventana bajo la barra superior.
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      const top = stage.getBoundingClientRect().top + (document.fullscreenElement ? 0 : window.scrollY)
      const next = { width: Math.floor(stage.clientWidth), height: Math.floor(window.innerHeight - top - STAGE_BOTTOM_MARGIN) }
      setBox((prev) => (prev.width === next.width && prev.height === next.height ? prev : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(stage)
    if (rootRef.current) ro.observe(rootRef.current.querySelector(".ms-toolbar") ?? rootRef.current)
    window.addEventListener("resize", measure)
    document.addEventListener("fullscreenchange", measure)
    return () => {
      ro.disconnect()
      window.removeEventListener("resize", measure)
      document.removeEventListener("fullscreenchange", measure)
    }
  }, [hasTiles, noticeCount])

  const plan = planLayout(visible, primary, layout, box, { narrow })

  useEffect(() => {
    if (visible.length < MAX_SELECTED) setLimitHit(false)
  }, [visible.length])

  const toggle = (key: string) => {
    // Límite de reproductores activos (no de participantes en la lista): se avisa al intentar el décimo.
    if (!selected.includes(key) && visible.length >= MAX_SELECTED) {
      setLimitHit(true)
      return
    }
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  const audioFor = (key: string, s: LiveStream): AudioControl | null => {
    const tw = twitchPlayers.current.get(key)
    if (tw) {
      return {
        setMuted: (m) => {
          tw.setMuted(m)
          if (!m && tw.getVolume() < 0.05) tw.setVolume(0.5)
        },
      }
    }
    const frame = frames.current.get(key)
    // API oficial del reproductor de YouTube (enablejsapi=1) y reproductor de simulación: comandos por postMessage.
    const isMock = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_SOLOGAE_MOCK === "1"
    if (frame && (s.platform === "youtube" || isMock)) {
      return { setMuted: (m) => frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func: m ? "mute" : "unMute", args: [] }), "*") }
    }
    return null
  }

  const toggleAudio = (key: string, s: LiveStream) => {
    const tw = twitchPlayers.current.get(key)
    // Twitch: el estado real lo da getMuted() (el usuario puede haberlo cambiado en el reproductor).
    const mute = tw ? !tw.getMuted() : Boolean(unmuted[key])
    audioFor(key, s)?.setMuted(mute)
    setUnmuted((prev) => ({ ...prev, [key]: !mute }))
  }

  const onTwitchReady = (key: string) => (player: TwitchPlayerApi | null) => {
    if (player) {
      twitchPlayers.current.set(key, player)
      setUnmuted((prev) => ({ ...prev, [key]: !player.getMuted() }))
    } else twitchPlayers.current.delete(key)
    setTwitchReady((prev) => ({ ...prev, [key]: Boolean(player) }))
  }

  const goBack = () => {
    // Página anterior; si se abrió directamente (sin historial), Inicio.
    if (window.history.length > 1) router.back()
    else router.push("/")
  }

  const toggleClean = () => {
    const next = !clean
    clearTimeout(barsTimer.current)
    setClean(next)
    setShownBars(next ? null : "all")
    try {
      window.localStorage.setItem(CLEAN_MODE_KEY, next ? "1" : "0")
    } catch {
      // Sin almacenamiento, la preferencia dura hasta salir de la página.
    }
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen?.()
  }

  const state = live.isPending ? "loading" : streams.length === 0 ? (failed ? "error" : "empty") : visible.length === 0 ? "none-selected" : "live"

  return (
    <div className="ms-root" ref={rootRef} data-testid="multistream" data-state={state} data-layout={plan.mode} data-count={visible.length}>
      <header className="ms-toolbar">
        <button type="button" className="ms-btn" onClick={goBack} data-testid="ms-back">
          <span aria-hidden="true">←</span> Volver
        </button>
        <h1 className="ms-title">
          Multi<span className="accent">stream</span>
        </h1>

        <div className="ms-layouts" role="group" aria-label="Distribución">
          {MULTISTREAM_LAYOUTS.map((l) => (
            <button
              key={l}
              type="button"
              className="ms-btn ms-icon-btn"
              aria-pressed={layout === l}
              aria-label={LAYOUT_LABEL[l]}
              title={LAYOUT_LABEL[l]}
              data-testid={`ms-layout-${l}`}
              onClick={() => setLayout(l)}
            >
              <LayoutIcon layout={l} />
            </button>
          ))}
        </div>

        <div className="ms-picker" ref={pickerRef}>
          <button
            type="button"
            className="ms-btn ms-picker-btn"
            aria-expanded={pickerOpen}
            aria-controls="ms-picker-list"
            onClick={() => setPickerOpen((o) => !o)}
            disabled={streams.length === 0}
            data-testid="ms-picker"
          >
            <span className="ms-dot" aria-hidden="true" /> Directos <strong>{visible.length}/{streams.length}</strong>
            <span aria-hidden="true">▾</span>
          </button>
          {pickerOpen && (
            <div className="ms-picker-panel" id="ms-picker-list" role="group" aria-label="Participantes en directo">
              <p className={`ms-picker-note${limitHit ? " ms-picker-alert" : ""}`} role={limitHit ? "alert" : undefined} data-testid="ms-limit">
                {limitHit ? msLimitText(MAX_SELECTED) : `Hasta ${MAX_SELECTED} transmisiones a la vez.`}
              </p>
              <ul>
                {streams.map((s) => {
                  const checked = selected.includes(s.key)
                  return (
                    <li key={s.key}>
                      <label className="ms-picker-row">
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-disabled={!checked && visible.length >= MAX_SELECTED}
                          onChange={() => toggle(s.key)}
                          data-testid={`ms-pick-${s.key}`}
                        />
                        {s.avatarUrl ? (
                          <FallbackImage src={s.avatarUrl} alt="" className="ms-avatar" />
                        ) : (
                          <span className="ms-avatar ms-avatar-initial" aria-hidden="true">{s.alias.charAt(0).toUpperCase()}</span>
                        )}
                        <span className="ms-picker-name">{s.alias}</span>
                        <PlatformIcon platform={s.platform} />
                        <span className="ms-picker-viewers">{s.viewers === null ? "" : `${formatViewers(s.viewers)}`}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Texto fijo: si cambiara de ancho, la barra superior podría saltar de línea y redimensionar los reproductores. */}
        <button
          type="button"
          className="ms-btn"
          onClick={toggleClean}
          aria-pressed={clean}
          title={clean ? "Mostrar siempre las barras de los reproductores" : "Ocultar las barras de los reproductores"}
          data-testid="ms-clean"
        >
          Modo limpio
        </button>

        {canFullscreen && (
          <button type="button" className="ms-btn" onClick={toggleFullscreen} aria-pressed={fullscreen} data-testid="ms-fullscreen">
            {fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
          </button>
        )}
      </header>

      {platformErrors.length > 0 && streams.length > 0 && (
        <p className="ms-notice" role="status">
          No se pudo comprobar {platformErrors.join(" ni ")}. Se muestran las transmisiones de las demás plataformas.
        </p>
      )}

      {state === "loading" && <p className="ms-state-text" aria-busy="true">Comprobando transmisiones…</p>}

      {(state === "empty" || state === "error" || state === "none-selected") && (
        <div className="ms-empty" role="status" data-testid="ms-empty">
          <SleepingTv className="ms-tv" />
          {state === "none-selected" ? (
            <>
              <h2 className="ms-empty-title">{MS_NONE_SELECTED_TITLE}</h2>
              <p className="ms-state-text">{MS_NONE_SELECTED_TEXT}</p>
            </>
          ) : state === "error" ? (
            <>
              <h2 className="ms-empty-title">{STREAMS_ERROR_TEXT}</h2>
              <p className="ms-state-text">Volveremos a intentarlo automáticamente en unos instantes.</p>
            </>
          ) : (
            <>
              <h2 className="ms-empty-title">{STREAMS_EMPTY_TITLE}</h2>
              <p className="ms-state-text">{MS_NO_LIVE_TEXT}</p>
            </>
          )}
        </div>
      )}

      {/* Un único contenedor estable: los reproductores nunca cambian de padre ni de orden. */}
      <div
        ref={stageRef}
        className={`ms-stage${narrow ? " ms-narrow" : ""}`}
        hidden={visible.length === 0}
        style={{ height: plan.height }}
      >
        {parents.length > 0 &&
          visible.map((key) => {
            const s = byKey.get(key)!
            const src = srcFor(s)
            const isPrimary = visible.length > 1 && key === (primary ?? visible[0])
            const t = plan.tiles[key]
            // Simulación (RF-87): reproductor local. Condición literal: el build de producción elimina la rama.
            const isMock = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_SOLOGAE_MOCK === "1"
            const useTwitchApi = s.platform === "twitch" && Boolean(src) && !isMock
            const canAudio = s.platform === "youtube" || isMock || Boolean(twitchReady[key])
            const barShown = !clean || shownBars === "all" || shownBars?.key === key
            const title = `Transmisión de ${s.alias} en ${PLATFORM_LABEL[s.platform]}`
            return (
              <div
                key={key}
                className={`ms-cell${isPrimary ? " ms-primary" : ""}`}
                style={t ? { left: t.x, top: t.y, width: t.w, height: t.h } : { display: "none" }}
                data-key={key}
                data-platform={s.platform}
                data-primary={isPrimary}
              >
                <div className="ms-frame">
                  {useTwitchApi ? (
                    <TwitchPlayer channel={s.username} parents={parents} title={title} fallbackSrc={src} onReady={onTwitchReady(key)} />
                  ) : src ? (
                    <iframe
                      ref={(el) => {
                        if (el) frames.current.set(key, el)
                        else frames.current.delete(key)
                      }}
                      src={src}
                      title={title}
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                      className="ms-iframe"
                      data-channel={s.username}
                    />
                  ) : (
                    <div className="ms-tile-error" role="status">
                      <p>No se puede reproducir esta transmisión aquí.</p>
                      <a href={s.channelUrl} target="_blank" rel="noopener noreferrer" className="sg-btn-ghost">Abrir en {PLATFORM_LABEL[s.platform]} ↗</a>
                    </div>
                  )}
                  {clean && (
                    <div
                      className="ms-bar-zone"
                      aria-hidden="true"
                      onPointerMove={(e) => e.pointerType !== "touch" && revealBars({ key })}
                      // Táctil: en `click` (último evento del toque) para no pulsar un botón recién aparecido.
                      onClick={() => revealBars({ key })}
                    />
                  )}
                  <div
                    className="ms-tile-bar"
                    data-shown={barShown}
                    onPointerMove={clean ? () => revealBars({ key }) : undefined}
                    onPointerDown={clean ? () => revealBars({ key }) : undefined}
                  >
                    <PlatformIcon platform={s.platform} size={14} />
                    <span className="ms-tile-name">{s.alias}</span>
                    {s.viewers !== null && <span className="ms-tile-viewers">{formatViewers(s.viewers)}</span>}
                    {isPrimary ? (
                      <span className="ms-badge" data-testid="ms-primary-badge">Principal</span>
                    ) : visible.length > 1 ? (
                      <button type="button" className="ms-mini" onClick={() => setPrimary(key)} aria-label={`Hacer principal a ${s.alias}`}>
                        ★<span className="ms-mini-label"> Principal</span>
                      </button>
                    ) : null}
                    {canAudio ? (
                      <button type="button" className="ms-mini" onClick={() => toggleAudio(key, s)} aria-pressed={Boolean(unmuted[key])} aria-label={`${unmuted[key] ? "Silenciar" : "Activar audio de"} ${s.alias}`}>
                        {unmuted[key] ? "🔊" : "🔇"}
                      </button>
                    ) : (
                      <span className="ms-mini-note" title="El audio se activa desde el propio reproductor">🔇</span>
                    )}
                    <button type="button" className="ms-mini" onClick={() => toggle(key)} aria-label={`Quitar a ${s.alias}`}>
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
      </div>
    </div>
  )
}
