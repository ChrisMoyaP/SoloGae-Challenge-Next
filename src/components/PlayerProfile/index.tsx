"use client"

import { formatKda } from "@/utils/kda"
import { calcWinrate } from "@/utils/CalcWinrate"
import { useEffect, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import type { PlayerSnapshots } from "@/types/Snapshot"
import LiveBadge from "./LiveBadge"
import MatchCard from "@/components/MatchCard"
import MatchHistory from "./MatchHistory"
import PlayPatterns from "./PlayPatterns"
import PlayerRecords from "./PlayerRecords"
import ChampionStatsTable from "./ChampionStatsTable"
import { ChampionTable, RoleStrip } from "./ChampionsRoles"
import { groupMatches } from "./playStats"
import { PLATFORM_LABEL, resolveParticipantStream } from "@/lib/streams/streamUrl"
import "./styles.css"
import { ROLE_LABEL } from "@/constants/roles"
import { useRuneIcons } from "@/hooks/useRuneIcons"
import { useFavoritePlayers } from "@/hooks/useFavoritePlayers"
import { buildOpggUrl } from "@/utils/OpGG"
import { formatTierEs, getTierEmblemUrl } from "@/utils/playerUrl"
import FallbackImage from "@/components/FallbackImage"
import { ChunkSkeleton, LoadingGroup, Skeleton, useLoading } from "@/components/Skeleton"
import {
  getChampionImageUrl,
} from "@/utils/dataDragon"
import { ApiRequestError } from "@/lib/clientApi"
import { leaderboardAdminFlags, prizeIneligibilityReason } from "@/lib/eligibility"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import { PLATFORMS, resolvePlatform } from "@/constants/regions"
// RF-51/52: secciones bajo el pliegue, cargadas bajo demanda.
const PerformanceHistory = dynamic(() => import("@/components/PerformanceHistory"), {
  loading: () => <ChunkSkeleton height="330px" />,
})
const TournamentActivity = dynamic(() => import("@/components/TournamentActivity"), {
  loading: () => <ChunkSkeleton height="260px" />,
})
const PlayerChallengeProgress = dynamic(
  () => import("@/components/Challenges").then((m) => m.PlayerChallengeProgress),
  { loading: () => <ChunkSkeleton height="300px" /> },
)
import { RANK_CHART_REFRESH_MS, useLeaderboardQuery, usePlayerDetailQuery, usePlayerHistoryQuery, usePlayerQuery, useSnapshotsQuery, useTournamentStatsQuery } from "@/hooks/useSharedQueries"
import { getEventConfig } from "@/constants/events"
import { SimulatedStatsNotice } from "@/components/DataSourceNotice"
import { DATA_SOURCE_NOTICES } from "@/constants/dataSource"

const TrendChart = dynamic(() => import("./TrendChart"), {
  ssr: false,
  loading: () => <ChunkSkeleton height="280px" />,
})

interface Props {
  gameName: string
  tagLine: string
  onBack?: () => void
  /** Pestaña con la que se abre (enlace `?tab=historial` desde el ranking). */
  initialTab?: ProfileTab
}

const EMPTY_SNAPSHOTS: PlayerSnapshots[] = []

/** RF-76: misma fórmula y precisión que el ranking (`calcWinrate`). */
function winrate(wins: number, total: number) {
  return calcWinrate(wins, total - wins)
}

const ACTIVE_LABEL = "Jugador activo"

function participantStatus(base: ParticipantRow["base"]): string {
  if (base.competitionStatus === "suspended") return "Suspendido"
  const reason = prizeIneligibilityReason(leaderboardAdminFlags(base))
  return reason === "Descalificado" || reason === "Retirado" ? reason : ACTIVE_LABEL
}

export type ProfileTab = "resumen" | "estadisticas" | "historial" | "campeones" | "logros"

function ProfileDonut({ pct }: { pct: number }) {
  const radius = 38
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(100, pct))
  const offset = circumference - (clamped / 100) * circumference

  return (
    <div className="sg-prof-donut-wrap">
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--bg3)"
          strokeWidth="8"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="8"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 48 48)"
        />
      </svg>
      <div className="sg-prof-donut-center">{clamped}%</div>
    </div>
  )
}

export default function PlayerProfile({ gameName, tagLine, onBack, initialTab = "resumen" }: Props) {
  const playerQuery = usePlayerQuery(gameName, tagLine)
  const tournamentQuery = useTournamentStatsQuery()
  const snapshotsQuery = useSnapshotsQuery({ refetchIntervalMs: RANK_CHART_REFRESH_MS })
  const data = playerQuery.data ?? null
  const loading = playerQuery.isLoading
  const notFound = playerQuery.error instanceof ApiRequestError && playerQuery.error.status === 404
  const tournament = tournamentQuery.data ?? null
  const snapshots = snapshotsQuery.data ?? EMPTY_SNAPSHOTS
  const [expandedMatch, setExpandedMatch] = useState<string | null>(null)
  const getRuneIcon = useRuneIcons()
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab)
  const { isFavorite, toggleFavorite } = useFavoritePlayers()

  // Estado administrativo real; mientras no se conoce, no se afirma nada.
  const leaderboard = useLeaderboardQuery()
  const base = leaderboard.data?.find((r) => r.base.gameName.toLowerCase() === gameName.toLowerCase() && r.base.tagLine.toLowerCase() === tagLine.toLowerCase())?.base
  const status = base ? participantStatus(base) : null

  const playerKey = `${gameName}#${tagLine}`
  const following = isFavorite(playerKey)

  function toggleFollow() {
    toggleFavorite(playerKey)
  }

  useEffect(() => {
    setExpandedMatch(null)
  }, [gameName, tagLine])

  const event = getEventConfig()
  const { soloQ } = data ?? {}
  const emblemUrl = getTierEmblemUrl(soloQ?.tier)

  const matches = useMemo(() => data?.matches ?? [], [data?.matches])
  // Promedios de todo el torneo (no solo de las partidas mostradas).
  const detailQuery = usePlayerDetailQuery(gameName, tagLine)
  const detail = detailQuery.data?.stats
  const stats = detail && detail.games > 0 ? detail : null
  // Ciclo 8: canal de streaming (stream_url o, si falta, el usuario de Twitch heredado).
  const streamChannel = data ? resolveParticipantStream(data.streamUrl, data.twitchUsername) : null
  // Campeones y roles de todo el torneo, desde el mismo historial que Estadísticas y Logros.
  const history = usePlayerHistoryQuery(gameName, tagLine)
  // Todo lo que usan el encabezado y el Resumen: el perfil se muestra cuando está completo.
  useLoading([playerQuery, tournamentQuery, snapshotsQuery, leaderboard, detailQuery, history].some((q) => q.isLoading))
  const champions = useMemo(() => groupMatches(history.data?.matches ?? [], "championName"), [history.data?.matches])
  const roles = useMemo(() => groupMatches(history.data?.matches ?? [], "teamPosition"), [history.data?.matches])
  const topPos = roles[0]?.name

  const me =
    tournament?.players.find(
      (p) =>
        p.gameName.toLowerCase() === gameName.toLowerCase() &&
        p.tagLine.toLowerCase() === tagLine.toLowerCase(),
    ) ?? null

  // Victorias/derrotas/WR del torneo (match_participants en el periodo), no de Riot.
  const tournamentWins = me?.wins ?? 0
  const tournamentLosses = me?.losses ?? 0
  const wr = winrate(tournamentWins, tournamentWins + tournamentLosses)

  // Evolución de rango: SOLO snapshots/capturas reales del periodo (sin puntos inventados).
  const playerDailySnapshots = useMemo(() => {
    const alias = data?.alias
    if (!alias) return []
    return snapshots.find((s) => s.alias.toLowerCase() === alias.toLowerCase())?.snapshots ?? []
  }, [data?.alias, snapshots])

  const mainAvatarUrl =
    data?.topChamps?.[0]?.name
      ? getChampionImageUrl(data.topChamps[0].name)
      : emblemUrl

  /** Mensaje mientras no hay filas que mostrar; null si las hay. */
  const historyNotice = (rows: number) =>
    rows > 0 ? null : history.isLoading ? <Skeleton rows={3} height="2.6rem" /> : (
      <p className="empty-state">
        {history.isError ? "No se pudieron cargar las partidas del torneo." : "Aún no hay partidas registradas en el torneo."}
      </p>
    )

  const metricsCard = (
    <div className="sg-card" data-testid="player-metrics">
      <div className="sg-section-header">
        <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
          Datos principales
        </h2>
      </div>

      <div className="sg-prof-metrics-grid">
        <div className="sg-prof-metric-box">
          <div className="sg-prof-metric-icon teal">✦</div>
          <div>
            <div className="sg-prof-metric-label">KDA</div>
            <div className="sg-prof-metric-val">
              {stats ? formatKda(stats.avgKda) : "—"}
            </div>
            {stats && (
              <div className="sg-prof-metric-sub">
                {stats.avgKills.toFixed(1)} / {stats.avgDeaths.toFixed(1)} / {stats.avgAssists.toFixed(1)}
              </div>
            )}
          </div>
        </div>

        <div className="sg-prof-metric-box">
          <div className="sg-prof-metric-icon gold">🎯</div>
          <div>
            <div className="sg-prof-metric-label">
              Participación en kills
            </div>
            <div className="sg-prof-metric-val">
              {stats?.avgKillParticipation != null ? `${Math.round(stats.avgKillParticipation * 100)}%` : "—"}
            </div>
            <div className="sg-prof-metric-sub">Promedio del torneo</div>
          </div>
        </div>

        <div className="sg-prof-metric-box">
          <div className="sg-prof-metric-icon purple">💥</div>
          <div>
            <div className="sg-prof-metric-label">Daño por minuto</div>
            <div className="sg-prof-metric-val">
              {stats?.avgDamagePerMinute != null ? Math.round(stats.avgDamagePerMinute).toLocaleString("es-CL") : "—"}
            </div>
            <div className="sg-prof-metric-sub">DPM a campeones</div>
          </div>
        </div>

        <div className="sg-prof-metric-box">
          <div className="sg-prof-metric-icon gold">🛡️</div>
          <div>
            <div className="sg-prof-metric-label">
              CS por minuto
            </div>
            <div className="sg-prof-metric-val">
              {stats?.avgCsPerMinute != null ? stats.avgCsPerMinute.toFixed(1) : "—"}
            </div>
            <div className="sg-prof-metric-sub">Súbditos + monstruos</div>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="player-page">
      {onBack && (
        <button onClick={onBack} className="back-link">
          ← Volver a la clasificación
        </button>
      )}

      {loading && <Skeleton rows={2} height="190px" />}
      {notFound && <div className="empty-state">Jugador no encontrado.</div>}

      {data && (
        <>
          {/* ── 03. Perfil del jugador: Hero Banner Superior ── */}
          <section className="sg-prof-banner">
            <div className="sg-prof-banner-main">
              <div className="sg-prof-avatar-ring">
                <FallbackImage
                  src={mainAvatarUrl}
                  alt={data.alias ?? gameName}
                  className="sg-prof-avatar"
                />
              </div>

              <div className="sg-prof-identity">
                <SimulatedStatsNotice show={DATA_SOURCE_NOTICES.simulatedStats} />
                <div className="sg-prof-name-row">
                  <h1 className="sg-prof-title">{data.alias || gameName}</h1>
                  <span className="sg-prof-tag">
                    {gameName}#{tagLine}
                  </span>
                </div>

                <div className="sg-prof-status-row">
                  {status && <span className={`sg-prof-online-dot${status === ACTIVE_LABEL ? "" : " is-out"}`}>● {status}</span>}
                  {streamChannel && <LiveBadge channel={streamChannel} />}
                </div>

                <p className="sg-prof-bio">
                  Participante de SoloGae.
                </p>

                <div className="sg-prof-chips">
                  {streamChannel && (
                    <span className="sg-prof-chip" title={`Transmite en ${PLATFORM_LABEL[streamChannel.platform]}`}>Creador de contenido</span>
                  )}
                  <span className="sg-prof-chip">SoloQ</span>
                  <span className="sg-prof-chip">Región: {PLATFORMS[resolvePlatform(data.region)].label}</span>
                  {!history.isLoading && (
                    <span className="sg-prof-chip">{topPos ? `Rol: ${ROLE_LABEL[topPos] ?? topPos}` : "Rol sin datos"}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="sg-prof-banner-right">
              <blockquote className="sg-prof-quote">
                Estadísticas de SoloQ dentro del periodo del torneo.
              </blockquote>

              <div className="sg-prof-actions">
                <button
                  type="button"
                  className={`sg-btn ${following ? "sg-btn-primary" : "sg-btn-secondary"} sg-btn-sm`}
                  onClick={toggleFollow}
                >
                  {following ? "★ Siguiendo" : "Seguir"}
                </button>
                <a
                  href={buildOpggUrl(gameName, tagLine, data?.region)}
                  target="_blank"
                  rel="noreferrer"
                  className="sg-btn sg-btn-secondary sg-btn-sm"
                  title="Ver en OP.GG"
                >
                  OP.GG ↗
                </a>
              </div>
            </div>
          </section>

          {/* ── Tabs del Perfil ── */}
          <nav id="perfil-tabs" className="sg-prof-tabs" aria-label="Secciones del perfil">
            {(
              [
                { id: "resumen", label: "Resumen" },
                { id: "estadisticas", label: "Estadísticas" },
                { id: "historial", label: "Historial" },
                { id: "campeones", label: "Campeones" },
                { id: "logros", label: "Logros" },
              ] as { id: ProfileTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                className={`sg-prof-tab${activeTab === t.id ? " active" : ""}`}
                onClick={() => setActiveTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {/* Cada pestaña revela sus bloques a la vez. */}
          <LoadingGroup key={activeTab}>
          {/* ── Resumen: rango actual (Riot) | partidas del torneo | datos principales ── */}
          {activeTab === "resumen" && (
            <section className="sg-prof-top-grid">
              {/* Card 1: Rango actual */}
              <div className="sg-card sg-prof-rank-card">
                <div className="sg-prof-card-title">Rango actual</div>
                <div className="sg-prof-rank-center">
                  <FallbackImage
                    src={emblemUrl}
                    alt={formatTierEs(soloQ?.tier)}
                    className="sg-prof-crest-lg"
                  />
                  <div className="sg-prof-tier-title">
                    {formatTierEs(soloQ?.tier, soloQ?.rank)}
                  </div>
                  <div className="sg-prof-lp-sub">
                    {soloQ ? `${soloQ.leaguePoints.toLocaleString("es-CL")} LP` : "0 LP"}
                  </div>
                </div>
                <div className="sg-prof-rank-bar-row">
                  <div className="sg-prof-rank-bar">
                    <div
                      className="sg-prof-rank-bar-fill"
                      style={{
                        width: `${soloQ ? Math.min(100, Math.max(12, soloQ.leaguePoints)) : 10}%`,
                      }}
                    />
                  </div>
                  <span className="sg-prof-rank-top">
                    {me ? `Top #${me.position}` : "Torneo"}
                  </span>
                </div>
              </div>

              {/* Card 2: partidas del torneo (DB), no temporada ranked de Riot */}
              <div className="sg-card sg-prof-season-card">
                <div className="sg-prof-card-title">{event.name}</div>
                <div className="sg-prof-season-body">
                  <div className="sg-prof-wl-col">
                    <div className="sg-prof-wl-item">
                      <span className="sg-prof-wl-icon teal">✦</span>
                      <div>
                        <div className="sg-prof-wl-label">Victorias</div>
                        <div className="sg-prof-wl-val">{tournamentWins}</div>
                      </div>
                    </div>
                    <div className="sg-prof-wl-item">
                      <span className="sg-prof-wl-icon coral">⚡</span>
                      <div>
                        <div className="sg-prof-wl-label">Derrotas</div>
                        <div className="sg-prof-wl-val">{tournamentLosses}</div>
                      </div>
                    </div>
                  </div>

                  <div className="sg-prof-donut-col">
                    <ProfileDonut pct={wr} />
                    <span className="sg-prof-donut-caption">
                      Tasa de victorias
                    </span>
                    <span className="sg-prof-donut-caption" data-testid="tournament-games">
                      {(tournamentWins + tournamentLosses).toLocaleString("es-CL")} partidas
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="sg-prof-detail-btn"
                  onClick={() => setActiveTab("estadisticas")}
                >
                  Ver estadísticas detalladas →
                </button>
              </div>

              {metricsCard}
            </section>
          )}

          {activeTab === "resumen" && (
            <section className="sg-prof-mid-grid">
              <div className="sg-card">
                <TrendChart alias={data?.alias ?? gameName} daily={playerDailySnapshots} />
              </div>

              <div className="sg-card">
                <div className="sg-section-header">
                  <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
                    Campeones más jugados
                  </h2>
                  <button type="button" className="sg-btn-ghost" onClick={() => setActiveTab("campeones")}>
                    Ver todos →
                  </button>
                </div>
                {historyNotice(champions.length) ?? <ChampionTable champions={champions.slice(0, 5)} />}
              </div>
            </section>
          )}

          {activeTab === "resumen" && (
            <section className="sg-card">
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>Roles jugados</h2>
              </div>
              {historyNotice(roles.length) ?? <RoleStrip roles={roles} />}
            </section>
          )}

          {activeTab === "campeones" && (
            <section className="sg-card">
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>Campeones jugados</h2>
              </div>
              {historyNotice(champions.length) ?? <ChampionStatsTable gameName={gameName} tagLine={tagLine} champions={champions} />}
            </section>
          )}

          {/* ── RF-58/RF-59: evolución reconstruida desde las partidas reales ── */}
          {activeTab === "estadisticas" && (
            <section className="sg-card" style={{ marginBottom: "1.25rem" }}>
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
                  Evolución del rendimiento
                </h2>
              </div>
              <PerformanceHistory gameName={gameName} tagLine={tagLine} />
            </section>
          )}

          {/* PerformanceHistory ya muestra la carga y el error del mismo historial. */}
          {activeTab === "estadisticas" && history.data && (
            <section className="sg-card">
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>Patrones de juego</h2>
              </div>
              <PlayPatterns matches={history.data.matches} />
            </section>
          )}

          {/* ── RF-17: progreso en las categorías de premios ── */}
          {activeTab === "logros" && (
            <PlayerChallengeProgress gameName={gameName} tagLine={tagLine} />
          )}

          {activeTab === "logros" && <PlayerRecords gameName={gameName} tagLine={tagLine} />}

          {/* ── RF-72: días que cuentan para El Constante ── */}
          {activeTab === "logros" && (
            <section className="sg-card" aria-label="Calendario de constancia">
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>Calendario de constancia</h2>
              </div>
              <TournamentActivity gameName={gameName} tagLine={tagLine} />
            </section>
          )}

          {/* ── OBS-07: Historial completo (Neon, paginado) ── */}
          {activeTab === "historial" && (
            <MatchHistory key={playerKey} gameName={gameName} tagLine={tagLine} getRuneIcon={getRuneIcon} />
          )}

          {/* ── Resumen: últimas partidas ── */}
          {activeTab === "resumen" && (
            <div className="sg-card sg-parchment">
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
                  Últimas partidas
                </h2>
                <button
                  type="button"
                  className="sg-btn-ghost"
                  data-testid="ver-todas-partidas"
                  onClick={() => {
                    setActiveTab("historial")
                    document.getElementById("perfil-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }}
                >
                  Ver todas →
                </button>
              </div>

              {matches.length > 0 ? (
                <div className="match-list">
                  {matches.slice(0, 3).map((m) => (
                    <MatchCard
                      key={m.matchId}
                      match={m}
                      expanded={expandedMatch === m.matchId}
                      onToggle={() => setExpandedMatch(expandedMatch === m.matchId ? null : m.matchId)}
                      runeIcon={getRuneIcon(m.keystoneId)}
                    />
                  ))}
                </div>
              ) : (
                <p className="empty-state">
                  Este jugador aún no tiene partidas recientes registradas.
                </p>
              )}
            </div>
          )}
          </LoadingGroup>
        </>
      )}
    </div>
  )
}
