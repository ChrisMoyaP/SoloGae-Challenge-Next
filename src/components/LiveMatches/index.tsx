"use client"

import { Skeleton, useLoading } from "@/components/Skeleton"
import { useEffect, useMemo, useState } from "react"
import FallbackImage from "@/components/FallbackImage"
import PlatformIcon from "@/components/Multistream/PlatformIcon"
import { platformLabel, resolvePlatform, PLATFORMS } from "@/constants/regions"
import { useLiveGamesQuery, useTwitchLiveQuery } from "@/hooks/useSharedQueries"
import { PLATFORM_LABEL } from "@/lib/streams/streamUrl"
import type { LiveGame, LiveGamePlayer } from "@/types/LiveGame"
import { getChampionImageUrl } from "@/utils/dataDragon"
import "./styles.css"

export const ROTATE_MS = 5_000
/** El dato en Neon se renueva cada ~2 min: basta con revisar cada minuto. */
const REFRESH_MS = 60_000

const gameKey = (g: LiveGame) => `${g.platform ?? ""}:${g.gameId}`

/** "23:14" desde el comienzo; null si Riot aún no informa la hora (pantalla de carga). */
export function formatElapsed(startMs: number, nowMs: number): string | null {
  if (!startMs) return null
  const s = Math.max(0, Math.floor((nowMs - startMs) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

function Elapsed({ startMs }: { startMs: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const text = formatElapsed(startMs, now)
  return text ? <span className="lm-clock" title="Tiempo transcurrido">{text}</span> : null
}

function Team({ side, label, players }: { side: "blue" | "red"; label: string; players: LiveGamePlayer[] }) {
  return (
    <ul className={`lm-team lm-team--${side}`} aria-label={label}>
      {players.map((p, i) => {
        // Riot ID sin el #tag; los nombres ajenos se omiten si Riot no los entrega.
        const name = p.trackedAlias ?? p.riotId?.split("#")[0] ?? null
        return (
          <li key={`${p.championId}-${i}`} className={`lm-player${p.isTracked ? " is-tracked" : ""}`} data-tracked={p.isTracked || undefined}>
            <FallbackImage src={getChampionImageUrl(p.championName)} alt={p.championName} title={p.championName} className="lm-champ" />
            {name && <span className="lm-name" title={name}>{name}</span>}
            {p.isTracked && <span className="lm-tag">SoloGae</span>}
          </li>
        )
      })}
    </ul>
  )
}

function Match({ game }: { game: LiveGame }) {
  const live = useTwitchLiveQuery()
  const streams = live.data?.status === "ok" ? live.data.streamers : []
  const tracked = game.trackedAliases
  return (
    <article className="lm-match" data-testid="live-match" aria-label={`Partida de ${tracked.join(" y ")}`}>
      <div className="lm-meta">
        <span className="lm-region" title={PLATFORMS[resolvePlatform(game.platform)].name}>{platformLabel(game.platform)}</span>
        <span>{game.queueName}</span>
        <Elapsed startMs={game.gameStartTime} />
      </div>
      <div className="lm-versus">
        <Team side="blue" label="Equipo azul" players={game.players.filter((p) => p.teamId === 100)} />
        <span className="lm-vs" aria-hidden="true">VS</span>
        <Team side="red" label="Equipo rojo" players={game.players.filter((p) => p.teamId === 200)} />
      </div>
      <div className="lm-tracked">
        {tracked.map((alias) => {
          const stream = streams.find((s) => s.alias === alias)
          return stream ? (
            <a key={alias} href={stream.channelUrl} target="_blank" rel="noopener noreferrer" className="lm-stream" aria-label={`Ver a ${alias} en directo en ${PLATFORM_LABEL[stream.platform]}`}>
              <PlatformIcon platform={stream.platform} size={12} /> {alias} · En directo ↗
            </a>
          ) : (
            <span key={alias} className="lm-alias">{alias}</span>
          )
        })}
      </div>
    </article>
  )
}

/**
 * RF-05 (ciclo 10) — Carrusel de partidas en curso de Inicio. Muestra lo que la ingesta ya guardó en
 * Neon (/api/riot/live-games agrupa a los participantes de una misma partida); rotar es solo del
 * navegador y no genera solicitudes.
 */
export default function LiveMatches() {
  const query = useLiveGamesQuery(REFRESH_MS)
  const games = useMemo(
    () => [...(query.data?.games ?? [])].sort((a, b) => a.gameStartTime - b.gameStartTime || a.gameId - b.gameId),
    [query.data],
  )
  // Se recuerda la partida, no la posición: al terminar otra, la visible no salta.
  const [currentKey, setCurrentKey] = useState<string | null>(null)
  const [paused, setPaused] = useState(false)
  const loading = useLoading(query.isPending)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)

  const index = Math.max(0, games.findIndex((g) => gameKey(g) === currentKey))
  const current = games[index]
  const count = games.length
  const nextKey = count > 1 ? gameKey(games[(index + 1) % count]) : null
  const prevKey = count > 1 ? gameKey(games[(index - 1 + count) % count]) : null
  const visibleKey = current ? gameKey(current) : null
  const rotating = !paused && !hovered && !focused

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setPaused(true)
  }, [])

  useEffect(() => {
    if (!rotating || !nextKey) return
    const id = setTimeout(() => setCurrentKey(nextKey), ROTATE_MS)
    return () => clearTimeout(id)
  }, [rotating, nextKey, visibleKey])

  return (
    <section className="sg-card lm" aria-labelledby="lm-title" data-testid="home-live-matches">
      <div className="sg-section-header">
        <h2 className="sg-section-title" id="lm-title">Partidas en curso</h2>
        {!loading && count > 1 && (
          <div className="lm-controls">
            <button type="button" className="lm-btn" onClick={() => setCurrentKey(prevKey)} aria-label="Partida anterior">‹</button>
            <span className="lm-position" data-testid="live-match-position">{index + 1} / {count}</span>
            <button type="button" className="lm-btn" onClick={() => setCurrentKey(nextKey)} aria-label="Partida siguiente">›</button>
            <button type="button" className="lm-btn" onClick={() => setPaused((v) => !v)} aria-label={paused ? "Reanudar rotación" : "Pausar rotación"}>
              {paused ? "▶" : "❚❚"}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <Skeleton rows={5} height="2.9rem" />
      ) : current ? (
        <div
          className="lm-stage"
          aria-live={rotating && count > 1 ? "off" : "polite"}
          // Solo ratón y teclado: en táctil, "hover" quedaría activo después del toque.
          onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        >
          <Match key={visibleKey} game={current} />
        </div>
      ) : (
        <div className="lm-empty" role="status">
          <svg viewBox="0 0 64 64" width="52" height="52" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 10l26 26M12 10v8l22 22M12 10h8l22 22M30 44l12-12M38 40l12 12M52 10L38 24M52 10v8L42 28M52 10h-8L34 20M26 40L14 52M22 32l10 10" />
          </svg>
          <p>
            {query.isError ? "No se pudieron consultar las partidas en curso." : "No hay partidas en curso"}
          </p>
        </div>
      )}
    </section>
  )
}
