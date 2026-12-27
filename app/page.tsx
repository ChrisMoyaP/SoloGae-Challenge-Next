"use client"

import Link from "next/link"
import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import Countdown from "@/components/Countdown"
import {
  formatEventRange,
  getEventConfig,
} from "@/constants/events"
import { FEATURES } from "@/constants/features"
import { calcWinrate } from "@/utils/CalcWinrate"
import {
  buildPlayerUrl,
  formatTierEs,
  getTierEmblemUrl,
} from "@/utils/playerUrl"
import { getChampionImageUrl } from "@/utils/dataDragon"
import FallbackImage from "@/components/FallbackImage"
import ResultPill from "@/components/ResultPill"
import { prizeEligibleRows } from "@/lib/eligibility"
import { ENTRY_FEE_CLP, formatClp } from "@/constants/edition"
import { usePrizeDistribution } from "@/hooks/usePrizeDistribution"
import {
  useLeaderboardQuery,
  usePredictionQuery,
  useTwitchLiveQuery,
} from "@/hooks/useSharedQueries"

interface RecentTournamentMatch {
  matchId: string
  alias: string
  gameName: string
  tagLine: string
  championName: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  duration: number
  gameStartTimestamp: number
}

function formatRelativeTime(ts: number): string {
  if (!ts) return "Reciente"
  const diffMs = Date.now() - ts
  const mins = Math.max(1, Math.floor(diffMs / 60_000))
  if (mins < 60) return `Hace ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Hace ${hours} h`
  const days = Math.floor(hours / 24)
  return `Hace ${days} d`
}

// RF-51: secciones ocultas por flags (FEATURES.homeHeroContent, SHOW_COMMUNITY_BANNER) se
// cargan bajo demanda para no enviarlas en el JavaScript inicial de Inicio.
const HomeHeroContent = dynamic(() => import("@/components/HomeHiddenSections").then((m) => m.HomeHeroContent))
const CommunityBanner = dynamic(() => import("@/components/HomeHiddenSections").then((m) => m.CommunityBanner))
const SHOW_COMMUNITY_BANNER = false
// RF-73/RF-74: transmisiones en directo dentro del banner vacío (cargadas bajo demanda: el
// reproductor de Twitch y su lógica no forman parte del JavaScript inicial de Inicio).
const HomeStreams = dynamic(() => import("@/components/HomeStreams"), {
  ssr: false,
  loading: () => <div className="hs-placeholder" aria-hidden="true" />,
})

export default function HomePage() {
  const event = getEventConfig()
  const leaderboard = useLeaderboardQuery()
  const predictionQuery = usePredictionQuery()
  const rows = leaderboard.data ?? []
  const predictions = predictionQuery.data ?? []
  const loading = leaderboard.isLoading
  const [recentMatches, setRecentMatches] = useState<RecentTournamentMatch[]>(
    [],
  )

  // Pozo dinámico (RF-15): cálculo centralizado en usePrizeDistribution.
  const { distribution: prizeDistribution, basis: prizeBasis } = usePrizeDistribution()
  const prizeLabel = formatClp(prizeDistribution.total)

  useEffect(() => {
    fetch("/api/stats/recent-matches")
      .then((r) => (r.ok ? r.json() : { matches: [] }))
      .then((d: { matches?: RecentTournamentMatch[] }) =>
        setRecentMatches(d.matches ?? []),
      )
      .catch(() => {})
  }, [])

  // RF-92: Jugadores destacados solo entre participantes habilitados para premios.
  const featuredPlayers = prizeEligibleRows(rows).slice(0, 4)
  const topPrediction = predictions[0]

  // Streams: el contador del encabezado usa la misma consulta compartida que el módulo (sin peticiones extra).
  const showStreams = !FEATURES.homeHeroContent && FEATURES.homeStreams
  const live = useTwitchLiveQuery()
  const liveCount = live.data?.streamers?.length ?? 0
  const liveUnverified = live.data?.status === "unverified"
  // Con directos el panel es más alto y caben 8; cuando se apilan (≤ 1024 px) el CSS deja las 5 primeras.
  const showTop8 = showStreams && liveCount > 0
  const topPlayers = rows.slice(0, showTop8 ? 8 : 5)
  const [streamsExpanded, setStreamsExpanded] = useState(false)
  useEffect(() => {
    if (liveCount === 0) setStreamsExpanded(false)
  }, [liveCount])

  return (
    <main className="sg-container sg-home sg-home--dashboard">
      {/* Banner original (oculto por FEATURES.homeHeroContent): se conserva su ubicación si se reactiva. */}
      {FEATURES.homeHeroContent && (
        <section className="sg-hero">
          <HomeHeroContent event={event} prizeLabel={prizeLabel} />
        </section>
      )}

      {/* ── Fila 1: Ranking actual (55 %) + Streams en directo (45 %) ── */}
      <section
        className={`sg-home-top${showStreams ? "" : " sg-home-top--solo"}${streamsExpanded ? " is-streams-expanded" : ""}`}
        data-testid="home-top"
      >
        {/* Ranking actual (Top 5, u 8 con directos): protagonista del Inicio */}
        <div className="sg-card sg-home-ranking" data-testid="home-ranking">
          <div className="sg-section-header">
            <div className="sg-section-title-group">
              <h2 className="sg-section-title">Ranking actual</h2>
              <span className="sg-badge sg-badge-teal" data-testid="home-ranking-top">
                {showTop8 ? <><span className="sg-home-top8">Top 8</span><span className="sg-home-top5">Top 5</span></> : "Top 5"}
              </span>
            </div>
            <Link href="/ranking" className="sg-btn-ghost">
              Ver ranking →
            </Link>
          </div>

          <div className="sg-home-ranking-body" style={{ overflowX: "auto" }}>
            <table className="sg-mini-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Jugador</th>
                  <th>Rango</th>
                  <th>LP</th>
                  <th><abbr title="Victorias" aria-label="Victorias">V</abbr></th>
                  <th><abbr title="Derrotas" aria-label="Derrotas">D</abbr></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={6}
                      style={{
                        textAlign: "center",
                        color: "var(--text-muted)",
                        padding: "1.5rem",
                      }}
                    >
                      Cargando ranking...
                    </td>
                  </tr>
                ) : topPlayers.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", color: "var(--text-muted)", padding: "1.5rem" }}>
                      Aún no hay participantes en el ranking.
                    </td>
                  </tr>
                ) : (
                  topPlayers.map((item, idx) => {
                    const solo = item.data.soloQ
                    return (
                      <tr key={`${item.base.gameName}#${item.base.tagLine}`}>
                        <td>
                          <span
                            className={
                              idx === 0
                                ? "pos-1"
                                : idx === 1
                                  ? "pos-2"
                                  : idx === 2
                                    ? "pos-3"
                                    : ""
                            }
                            style={{ fontWeight: 700 }}
                          >
                            {idx + 1}
                          </span>
                        </td>
                        <td>
                          <Link
                            href={buildPlayerUrl(
                              item.base.gameName,
                              item.base.tagLine,
                            )}
                            className="sg-player-cell"
                          >
                            <FallbackImage
                              src={getTierEmblemUrl(solo?.tier)}
                              alt={solo?.tier ?? "Tier"}
                              className="sg-player-mini-avatar"
                            />
                            <span>{item.base.alias || item.base.gameName}</span>
                          </Link>
                        </td>
                        <td>
                          {solo ? (
                            <span
                              className={`tier-tag tier-${solo.tier.toLowerCase()}`}
                            >
                              {formatTierEs(solo.tier, solo.rank)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          <span className="sg-home-lp">{solo ? solo.lp.toLocaleString("es-CL") : "—"}</span>
                        </td>
                        <td style={{ fontWeight: 600 }}>
                          {item.tournament.wins}
                        </td>
                        <td style={{ color: "var(--text-muted)" }}>
                          {item.tournament.losses}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {showStreams && (
          <section
            className="sg-hero sg-hero--streams sg-home-streams"
            aria-label="Transmisiones en directo"
            data-testid="home-streams-card"
          >
            <div className="sg-home-streams-head">
              <div className="sg-section-title-group">
                <h2 className="sg-section-title">Streams en directo</h2>
                <span className={`sg-home-live-pill${liveCount > 0 && !liveUnverified ? " is-live" : ""}`} data-testid="home-live-pill">
                  <span className="sg-home-live-dot" aria-hidden="true" />
                  {liveUnverified ? `Canales · ${liveCount}` : liveCount > 0 ? `En directo · ${liveCount}` : "Sin directos"}
                </span>
              </div>
              {liveCount > 0 && (
                <button
                  type="button"
                  className="sg-btn-ghost sg-home-expand"
                  aria-pressed={streamsExpanded}
                  onClick={() => setStreamsExpanded((v) => !v)}
                  data-testid="home-streams-expand"
                >
                  {streamsExpanded ? "Volver a la vista normal" : "Expandir ⤢"}
                </button>
              )}
            </div>
            <HomeStreams />
          </section>
        )}
      </section>

      {/* ── Fila 2: Últimas partidas + Jugadores destacados ── */}
      <section className="sg-home-mid">
        {/* Últimas partidas */}
        <div className="sg-card" data-testid="home-recent">
          <div className="sg-section-header">
            <h2 className="sg-section-title">Últimas partidas</h2>
            <Link href="/stats" className="sg-btn-ghost">
              Ver todas →
            </Link>
          </div>

          <div className="sg-recent-list">
            {recentMatches.length === 0 ? (
              <p
                style={{
                  color: "var(--text-muted)",
                  fontSize: "0.85rem",
                  textAlign: "center",
                  padding: "1.5rem 0",
                }}
              >
                {loading
                  ? "Cargando partidas recientes..."
                  : "Aún no hay partidas del torneo registradas."}
              </p>
            ) : (
              recentMatches.slice(0, 5).map((m) => (
                <Link
                  key={m.matchId}
                  href={buildPlayerUrl(m.gameName, m.tagLine)}
                  className="sg-recent-item"
                >
                  <div className="sg-recent-who">
                    <FallbackImage
                      src={getChampionImageUrl(m.championName)}
                      alt={m.championName}
                      className="sg-recent-champ"
                    />
                    <span className="sg-recent-alias">{m.alias}</span>
                  </div>
                  <ResultPill win={m.win} duration={m.duration} />
                  <span className="sg-recent-kda">
                    {m.kills} / {m.deaths} / {m.assists}
                  </span>
                  <span className="sg-recent-time">
                    {formatRelativeTime(m.gameStartTimestamp)} →
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
        {/* Jugadores destacados (Top 4 habilitados para premios, RF-92) */}
        <div className="sg-card" data-testid="home-featured">
          <div className="sg-section-header">
            <h2 className="sg-section-title">Jugadores destacados</h2>
            <Link href="/ranking" className="sg-btn-ghost">
              Ver todos →
            </Link>
          </div>

          <div className="sg-featured-grid">
            {loading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="sg-featured-card">
                    <div className="sg-featured-avatar-wrap" />
                    <div className="sg-featured-info">
                      <div className="sg-featured-name">Cargando...</div>
                      <div className="sg-featured-tier">Actualizando información</div>
                    </div>
                  </div>
                ))
              : featuredPlayers.map((p) => {
                  const solo = p.data.soloQ
                  // WR de las partidas del torneo (no de la temporada ranked de Riot)
                  const wr = calcWinrate(p.tournament.wins, p.tournament.losses)
                  return (
                    <Link
                      key={`${p.base.gameName}#${p.base.tagLine}`}
                      href={buildPlayerUrl(p.base.gameName, p.base.tagLine)}
                      className="sg-featured-card"
                    >
                      <div className="sg-featured-avatar-wrap">
                        <FallbackImage
                          src={getTierEmblemUrl(solo?.tier)}
                          alt={solo?.tier ?? "Tier"}
                          className="sg-featured-avatar"
                        />
                      </div>
                      <div className="sg-featured-info">
                        <div className="sg-featured-name">
                          {p.base.alias || p.base.gameName}
                        </div>
                        <div className="sg-featured-tier">
                          {formatTierEs(solo?.tier, solo?.rank)}
                        </div>
                        <div className="sg-featured-wr">
                          <span>👑</span> {wr}% WR
                        </div>
                      </div>
                    </Link>
                  )
                })}
          </div>
        </div>
      </section>

      {/* ── Fila 3: Pozo · Periodo con cuenta regresiva · Predicción ── */}
      <section className="sg-summary-grid sg-home-bottom">
        {/* Card 2: Torneo / Premio Total */}
        <div className="sg-summary-card">
          <div className="sg-summary-top">
            <div className="sg-summary-icon gold">🏆</div>
            <div>
              <div className="sg-summary-kicker">PREMIO</div>
              <h2 className="sg-summary-heading">Pozo del torneo</h2>
              <div className="sg-summary-meta">
                {prizeBasis === "frozen" ? "Pozo congelado" : "Total estimado"}:{" "}
                <strong style={{ color: "var(--teal)" }}>
                  {prizeLabel} CLP
                </strong>
              </div>
            </div>
          </div>
          <div className="sg-summary-footer">
            <span>
              {prizeDistribution.participants}{" "}
              {prizeBasis === "frozen" ? "participantes confirmados (congelado)" : "participantes confirmados"} ·{" "}
              {formatClp(ENTRY_FEE_CLP)} c/u
            </span>
            <Link
              href="/premios"
              className="sg-arrow-circle"
              aria-label="Ver distribución de premios"
            >
              →
            </Link>
          </div>
        </div>

        {/* Card 1: Temporada Actual + Countdown */}
        <div className="sg-summary-card" data-testid="home-period">
          <div className="sg-summary-top">
            <div className="sg-summary-icon teal">✦</div>
            <div>
              <div className="sg-summary-kicker">PERIODO DEL TORNEO</div>
              <h2 className="sg-summary-heading">{event.name}</h2>
              <div className="sg-summary-meta">{formatEventRange(event)}</div>
            </div>
          </div>
          <Countdown start={event.start} end={event.end} compact />
        </div>

        {/* Card 3: Desafío Activo / Predicción */}
        <div className="sg-summary-card">
          <div className="sg-summary-top">
            <div className="sg-summary-icon coral">⚡</div>
            <div>
              <div className="sg-summary-kicker">PREDICCIÓN</div>
              <h2 className="sg-summary-heading">Predicción de ganador</h2>
              <div className="sg-summary-meta">
                {topPrediction?.pct != null
                  ? `Favorito actual: ${topPrediction.alias} (${topPrediction.pct.toFixed(1)}%)`
                  : "Aún no hay datos para calcular la predicción."}
              </div>
            </div>
          </div>
          <div className="sg-summary-footer">
            <span>Predicción completa en Ranking</span>
            <Link
              href="/ranking#prediccion"
              className="sg-arrow-circle"
              aria-label="Ver la predicción en Ranking"
            >
              →
            </Link>
          </div>
        </div>
      </section>

      {SHOW_COMMUNITY_BANNER && <CommunityBanner />}
    </main>
  )
}
