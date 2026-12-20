"use client"

import { calcKda, formatKda, sumKdaTotals } from "@/utils/kda"
import { formatEventShortDateTime } from "@/constants/events"
import { calcWinrate } from "@/utils/CalcWinrate"
import { useEffect, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import type { PlayerSnapshots } from "@/types/Snapshot"
import LiveBadge from "./LiveBadge"
import { PLATFORM_LABEL, resolveParticipantStream } from "@/lib/streams/streamUrl"
import "./styles.css"
import { useFavoritePlayers } from "@/hooks/useFavoritePlayers"
import { buildOpggUrl } from "@/utils/OpGG"
import { formatTierEs, getTierEmblemUrl } from "@/utils/playerUrl"
import FallbackImage from "@/components/FallbackImage"
import {
  getChampionImageUrl,
  getDataDragonDataUrl,
  getItemImageUrl,
  getRuneImageUrl,
} from "@/utils/dataDragon"
import { ApiRequestError } from "@/lib/clientApi"
import { PLATFORMS, resolvePlatform } from "@/constants/regions"
// RF-51/52: secciones bajo el pliegue, cargadas bajo demanda.
const PerformanceHistory = dynamic(() => import("@/components/PerformanceHistory"), {
  loading: () => <p className="empty-state">Cargando historial…</p>,
})
const TournamentActivity = dynamic(() => import("@/components/TournamentActivity"), {
  loading: () => <p className="empty-state">Cargando actividad…</p>,
})
const PlayerChallengeProgress = dynamic(
  () => import("@/components/Challenges").then((m) => m.PlayerChallengeProgress),
  { loading: () => <p className="empty-state">Cargando desafíos…</p> },
)
import { usePlayerQuery, useSnapshotsQuery, useTournamentStatsQuery } from "@/hooks/useSharedQueries"
import { formatEventDate, getEventConfig } from "@/constants/events"
import { SimulatedStatsNotice } from "@/components/DataSourceNotice"
import { DATA_SOURCE_NOTICES } from "@/constants/dataSource"

const TrendChart = dynamic(() => import("./TrendChart"), {
  ssr: false,
  loading: () => (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", fontSize: "0.82rem" }}>
      Cargando tendencia...
    </div>
  ),
})

interface Props {
  gameName: string
  tagLine: string
  onBack?: () => void
}

interface RuneEntry {
  id: number
  icon: string
  slots: { runes: { id: number; icon: string }[] }[]
}

const POSITION_ES: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungla",
  MIDDLE: "Mid",
  BOTTOM: "ADC",
  UTILITY: "Support",
}

const EMPTY_SNAPSHOTS: PlayerSnapshots[] = []

let cachedRunes: RuneEntry[] | null = null

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = String(seconds % 60).padStart(2, "0")
  return `${m}:${s}`
}

/** RF-76: misma fórmula y precisión que el ranking (`calcWinrate`). */
function winrate(wins: number, total: number) {
  return calcWinrate(wins, total - wins)
}

function avg(arr: number[]) {
  return arr.length === 0 ? 0 : arr.reduce((a, b) => a + b, 0) / arr.length
}

/** KDA de una partida (RF-61: definición única en src/utils/kda). */
function kdaRatio(kills: number, deaths: number, assists: number) {
  return calcKda({ kills, deaths, assists })
}

/** RF-83: fecha y hora de la partida en la zona del torneo (no la del navegador). */
const formatDate = formatEventShortDateTime

function formatRelative(ts: number): string {
  if (!ts) return "Reciente"
  const diffMs = Date.now() - ts
  const mins = Math.max(1, Math.floor(diffMs / 60_000))
  if (mins < 60) return `Hace ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Hace ${hours} h`
  const days = Math.floor(hours / 24)
  return `Hace ${days} d`
}

function rankValueDiff(delta: number): string {
  if (delta === 0) return "="
  const abs = Math.abs(delta)
  if (abs < 100) {
    return delta > 0 ? `+${delta} LP` : `${delta} LP`
  }
  const divs = Math.round(abs / 100)
  return delta > 0 ? `+${divs} div.` : `-${divs} div.`
}

function mode(arr: string[]): string {
  const counts: Record<string, number> = {}
  for (const v of arr) if (v) counts[v] = (counts[v] ?? 0) + 1
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""
}

function secondaryMode(arr: string[], primary: string): string {
  const counts: Record<string, number> = {}
  for (const v of arr) {
    if (v && v !== primary) counts[v] = (counts[v] ?? 0) + 1
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""
}

type ProfileTab = "resumen" | "estadisticas" | "historial" | "campeones" | "logros"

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
          stroke="var(--teal)"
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

export default function PlayerProfile({ gameName, tagLine, onBack }: Props) {
  const playerQuery = usePlayerQuery(gameName, tagLine)
  const tournamentQuery = useTournamentStatsQuery()
  const snapshotsQuery = useSnapshotsQuery()
  const data = playerQuery.data ?? null
  const loading = playerQuery.isLoading
  const notFound = playerQuery.error instanceof ApiRequestError && playerQuery.error.status === 404
  const tournament = tournamentQuery.data ?? null
  const snapshots = snapshotsQuery.data ?? EMPTY_SNAPSHOTS
  const [expandedMatch, setExpandedMatch] = useState<string | null>(null)
  const [runes, setRunes] = useState<RuneEntry[] | null>(cachedRunes)
  const [activeTab, setActiveTab] = useState<ProfileTab>("resumen")
  const { isFavorite, toggleFavorite } = useFavoritePlayers()

  const playerKey = `${gameName}#${tagLine}`
  const following = isFavorite(playerKey)

  function toggleFollow() {
    toggleFavorite(playerKey)
  }

  useEffect(() => {
    setExpandedMatch(null)
  }, [gameName, tagLine])

  useEffect(() => {
    if (cachedRunes) {
      setRunes(cachedRunes)
      return
    }
    fetch(getDataDragonDataUrl("runesReforged.json"))
      .then((r) => (r.ok ? (r.json() as Promise<RuneEntry[]>) : null))
      .then((d) => {
        if (d) {
          cachedRunes = d
          setRunes(d)
        }
      })
      .catch(() => {})
  }, [])

  function getRuneIcon(perkId: number | null): string | null {
    if (!perkId || !runes) return null
    for (const style of runes) {
      if (style.id === perkId)
        return getRuneImageUrl(style.icon)
      for (const slot of style.slots) {
        const rune = slot.runes.find((r) => r.id === perkId)
        if (rune)
          return getRuneImageUrl(rune.icon)
      }
    }
    return null
  }

  const event = getEventConfig()
  const { soloQ } = data ?? {}
  const emblemUrl = getTierEmblemUrl(soloQ?.tier)

  const matches = useMemo(() => data?.matches ?? [], [data?.matches])
  const avgKda =
    matches.length > 0
      ? {
          k: avg(matches.map((m) => m.kills)).toFixed(1),
          d: avg(matches.map((m) => m.deaths)).toFixed(1),
          a: avg(matches.map((m) => m.assists)).toFixed(1),
          // RF-61: KDA acumulado de las partidas mostradas (no cociente de promedios).
          ratio: formatKda(calcKda(sumKdaTotals(matches))),
        }
      : null

  const kpValues = matches
    .map((m) => m.killParticipation)
    .filter((v): v is number => v !== null)
  const dmgValues = matches
    .map((m) => m.damagePerMinute)
    .filter((v): v is number => v !== null)
  const avgKp = kpValues.length > 0 ? Math.round(avg(kpValues) * 100) : null
  const avgDmg = dmgValues.length > 0 ? Math.round(avg(dmgValues)) : null
  const avgCs =
    matches.length > 0
      ? Math.round(avg(matches.map((m) => m.totalMinionsKilled)))
      : null
  // Ciclo 8: canal de streaming (stream_url o, si falta, el usuario de Twitch heredado).
  const streamChannel = data ? resolveParticipantStream(data.streamUrl, data.twitchUsername) : null
  const topPos =
    matches.length > 0 ? mode(matches.map((m) => m.teamPosition)) : ""
  const secPos =
    matches.length > 0
      ? secondaryMode(
          matches.map((m) => m.teamPosition),
          topPos,
        )
      : ""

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

  const maxWr = tournament
    ? Math.max(...tournament.players.map((p) => p.wr), 1)
    : 1
  const rvMin = tournament?.minRankValue ?? 0
  const rvMax = tournament ? Math.max(tournament.maxRankValue, rvMin + 1) : 1
  const rvRange = rvMax - rvMin

  // Tendencia: SOLO snapshots reales del periodo. Sin datos suficientes no se inventan puntos.
  const playerSnapshotCount = useMemo(() => {
    const alias = data?.alias
    if (!alias) return 0
    return snapshots.find((s) => s.alias.toLowerCase() === alias.toLowerCase())?.snapshots.length ?? 0
  }, [data?.alias, snapshots])

  const trendData = useMemo(() => {
    const alias = data?.alias
    const playerSnap = alias
      ? snapshots.find((s) => s.alias.toLowerCase() === alias.toLowerCase())
      : null

    if (!playerSnap || playerSnap.snapshots.length < 2) return []
    return playerSnap.snapshots.map((s) => {
      const [, m, d] = s.date.split("-")
      return {
        label: `${d}/${m}`,
        value: s.rankValue,
        meta: `${formatTierEs(s.tier, s.rank)} (${s.lp} LP)`,
      }
    })
  }, [data?.alias, snapshots])

  const trendDeltaPct = useMemo(() => {
    if (trendData.length < 2) return "—"
    const first = trendData[0].value || 1
    const last = trendData[trendData.length - 1].value || first
    const pct = Math.round(((last - first) / first) * 100)
    return pct >= 0 ? `+${pct}%` : `${pct}%`
  }, [trendData])

  const mainAvatarUrl =
    data?.topChamps?.[0]?.name
      ? getChampionImageUrl(data.topChamps[0].name)
      : emblemUrl

  return (
    <div className="player-page">
      {onBack && (
        <button onClick={onBack} className="back-link">
          ← Volver a la clasificación
        </button>
      )}

      {loading && <div className="profile-loading">Cargando perfil del jugador...</div>}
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
                  <span className="sg-prof-online-dot">● Jugador activo</span>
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
                  <span className="sg-prof-chip">
                    {topPos
                      ? `Rol: ${POSITION_ES[topPos] ?? topPos}`
                      : "Rol sin datos"}
                  </span>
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
          <nav className="sg-prof-tabs" aria-label="Secciones del perfil">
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

          {/* ── Fila 1: Rango actual (Riot) | Partidas del torneo | Información ── */}
          {(activeTab === "resumen" || activeTab === "estadisticas") && (
            <section className="sg-prof-top-grid">
              {/* Card 1: Rango actual */}
              <div className="sg-card sg-prof-rank-card">
                <div className="sg-prof-card-title">Rango actual</div>
                <div className="sg-prof-rank-center">
                  <FallbackImage
                    src={emblemUrl}
                    alt={soloQ?.tier ?? "Unranked"}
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

              {/* Card 3: Información */}
              <div className="sg-card sg-prof-info-card">
                <div className="sg-prof-card-title">Información</div>
                <div className="sg-prof-info-list">
                  <div className="sg-prof-info-row">
                    <span className="sg-prof-info-label">🌐 Región</span>
                    <span className="sg-prof-info-val">
                      {PLATFORMS[resolvePlatform(data.region)].label} ({PLATFORMS[resolvePlatform(data.region)].name})
                    </span>
                  </div>
                  <div className="sg-prof-info-row">
                    <span className="sg-prof-info-label">⚔️ Rol principal</span>
                    <span className="sg-prof-info-val">
                      {topPos ? (POSITION_ES[topPos] ?? topPos) : "Sin datos"}
                    </span>
                  </div>
                  <div className="sg-prof-info-row">
                    <span className="sg-prof-info-label">
                      🛡️ Roles secundarios
                    </span>
                    <span className="sg-prof-info-val">
                      {secPos
                        ? (POSITION_ES[secPos] ?? secPos)
                        : "Sin datos"}
                    </span>
                  </div>
                  <div className="sg-prof-info-row">
                    <span className="sg-prof-info-label">📅 Inicio del torneo</span>
                    <span className="sg-prof-info-val">{formatEventDate(event.start)}</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* ── Fila 2: Tendencia de rendimiento + Campeones favoritos ── */}
          {(activeTab === "resumen" || activeTab === "campeones") && (
            <section className="sg-prof-mid-grid">
              {/* Gráfico de Tendencia de rendimiento */}
              <div className="sg-card">
                <div className="sg-section-header">
                  <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
                    Evolución de rango
                  </h2>
                  <span className="sg-badge sg-badge-teal">{trendDeltaPct}</span>
                </div>

                <div style={{ width: "100%", height: 210 }}>
                  {trendData.length >= 2 ? (
                    <TrendChart data={trendData} />
                  ) : (
                    <p className="empty-state">
                      {playerSnapshotCount === 0
                        ? "Aún no hay registros diarios de rango en este torneo."
                        : "Solo hay un registro diario de rango. El LP se guarda una vez al día; la evolución de partidas está en «Evolución del rendimiento»."}
                    </p>
                  )}
                </div>
              </div>

              {/* Campeones favoritos */}
              <div className="sg-card">
                <div className="sg-section-header">
                  <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
                    Campeones más jugados
                  </h2>
                  <button
                    type="button"
                    className="sg-btn-ghost"
                    onClick={() => setActiveTab("campeones")}
                  >
                    Ver todos →
                  </button>
                </div>

                {(data.topChamps?.length ?? 0) > 0 ? (
                  <div className="sg-prof-champs-grid">
                    {data.topChamps?.map((champ) => {
                      const champWr = winrate(champ.wins, champ.games)
                      return (
                        <div key={champ.name} className="sg-prof-champ-tile">
                          <FallbackImage
                            src={getChampionImageUrl(champ.name)}
                            alt={champ.name}
                            className="sg-prof-champ-img"
                          />
                          <div className="sg-prof-champ-name">{champ.name}</div>
                          <div className="sg-prof-champ-wr">{champWr}% WR</div>
                          <div className="sg-prof-champ-games">
                            {champ.games} part.
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="empty-state">
                    Sin campeones registrados recientemente.
                  </p>
                )}
              </div>
            </section>
          )}

          {/* ── RF-58/RF-59: evolución reconstruida desde las partidas reales ── */}
          {(activeTab === "resumen" || activeTab === "estadisticas") && (
            <section className="sg-card" style={{ marginBottom: "1.25rem" }}>
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
                  Evolución del rendimiento
                </h2>
              </div>
              <PerformanceHistory gameName={gameName} tagLine={tagLine} />
            </section>
          )}

          {/* ── RF-68/RF-69/RF-72: constancia, partidas perfectas y rachas ── */}
          {(activeTab === "resumen" || activeTab === "logros") && (
            <section className="sg-card" style={{ marginBottom: "1.25rem" }} aria-label="Actividad en el torneo">
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>Actividad en el torneo</h2>
              </div>
              <TournamentActivity gameName={gameName} tagLine={tagLine} />
            </section>
          )}

          {/* ── RF-17: progreso en las categorías de premios ── */}
          {(activeTab === "resumen" || activeTab === "logros") && (
            <div style={{ marginBottom: "1.25rem" }}>
              <PlayerChallengeProgress gameName={gameName} tagLine={tagLine} />
            </div>
          )}

          {/* ── Comparativa en el Torneo (visible en Estadísticas y Logros) ── */}
          {(activeTab === "estadisticas" || activeTab === "logros") &&
            me &&
            tournament && (
              <section className="sg-card" style={{ marginBottom: "1.25rem" }}>
                <div className="sg-section-header">
                  <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
                    Comparativa contra {event.name}
                  </h2>
                  <span className="sg-badge sg-badge-tournament">
                    Puesto #{me.position} de {tournament.players.length}
                  </span>
                </div>

                <div className="tournament-section" style={{ marginBottom: 0 }}>
                  <div className="compare-row">
                    <span className="compare-label">WR</span>
                    <span className="compare-val">{me.wr}%</span>
                    <div className="compare-bar-wrap">
                      <div
                        className="compare-bar-fill"
                        style={{ width: `${(me.wr / maxWr) * 100}%` }}
                      />
                    </div>
                    <div className="compare-right">
                      <span className="compare-avg-text">
                        vs {tournament.avgWr}% promedio
                      </span>
                      <span
                        className={`compare-indicator ${me.wr > tournament.avgWr ? "above" : me.wr < tournament.avgWr ? "below" : "equal"}`}
                      >
                        {me.wr > tournament.avgWr
                          ? `+${me.wr - tournament.avgWr}%`
                          : me.wr < tournament.avgWr
                            ? `${me.wr - tournament.avgWr}%`
                            : "="}
                      </span>
                    </div>
                  </div>

                  <div className="compare-row">
                    <span className="compare-label">Rank</span>
                    <span className="compare-val">{me.lp} LP</span>
                    <div className="compare-bar-wrap">
                      <div
                        className="compare-bar-fill"
                        style={{
                          width: `${((me.rankValue - rvMin) / rvRange) * 100}%`,
                        }}
                      />
                    </div>
                    <div className="compare-right">
                      <span className="compare-avg-text">
                        vs {tournament.avgRankValue} pts promedio
                      </span>
                      <span
                        className={`compare-indicator ${me.rankValue > tournament.avgRankValue ? "above" : me.rankValue < tournament.avgRankValue ? "below" : "equal"}`}
                      >
                        {rankValueDiff(me.rankValue - tournament.avgRankValue)}
                      </span>
                    </div>
                  </div>
                </div>
              </section>
            )}

          {/* ── Fila 3: Últimas partidas + Datos principales (2x2) ── */}
          <section className="sg-prof-bottom-grid">
            {/* Últimas partidas */}
            <div className="sg-card">
              <div className="sg-section-header">
                <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
                  Últimas partidas
                </h2>
                <button
                  type="button"
                  className="sg-btn-ghost"
                  onClick={() => setActiveTab("historial")}
                >
                  Ver todas →
                </button>
              </div>

              {matches.length > 0 ? (
                <div className="match-list">
                  {matches.map((m) => {
                    const ratio = kdaRatio(m.kills, m.deaths, m.assists)
                    const kdaClass =
                      ratio >= 3 ? "great" : ratio < 1 ? "poor" : "normal"
                    const isExpanded = expandedMatch === m.matchId
                    const blueTeam = m.participants.filter(
                      (p) => p.teamId === 100,
                    )
                    const redTeam = m.participants.filter(
                      (p) => p.teamId === 200,
                    )
                    const itemIds = [
                      m.item0,
                      m.item1,
                      m.item2,
                      m.item3,
                      m.item4,
                      m.item5,
                    ]
                    const runeIcon = getRuneIcon(m.keystoneId)

                    return (
                      <div
                        key={m.matchId}
                        className={`match-card ${m.win ? "win" : "loss"}`}
                        onClick={() =>
                          setExpandedMatch(isExpanded ? null : m.matchId)
                        }
                      >
                        <div className="match-card-row">
                          <FallbackImage
                            src={getChampionImageUrl(m.championName)}
                            alt={m.championName}
                            className="match-champ-icon"
                          />
                          <span
                            className={m.win ? "sg-pill-win" : "sg-pill-loss"}
                          >
                            {m.win ? "Victoria" : "Derrota"}
                          </span>
                          <div className="match-kda">
                            {m.kills} / {m.deaths} / {m.assists}
                          </div>
                          <div className="match-champ-name">
                            Grieta del Invocador
                          </div>
                          <div className="match-duration">
                            {formatRelative(m.gameStartTimestamp)} →
                          </div>
                        </div>

                        {isExpanded && (
                          <div
                            className="match-expand"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="match-expand-header">
                              <div>
                                <div className={`match-detail-kda ${kdaClass}`}>
                                  {m.kills} / {m.deaths} / {m.assists}
                                </div>
                                <div className="match-detail-ratio">
                                  ratio {ratio.toFixed(2)} ·{" "}
                                  {formatDuration(m.duration)}
                                </div>
                              </div>

                              {runeIcon && (
                                <FallbackImage
                                  src={runeIcon}
                                  alt="keystone"
                                  className="rune-icon"
                                />
                              )}

                              <div className="match-date">
                                {formatDate(m.gameStartTimestamp)}
                              </div>
                            </div>

                            <div className="match-detail-stats">
                              {m.killParticipation !== null && (
                                <div className="match-detail-stat">
                                  <span className="match-detail-stat-value">
                                    {Math.round(m.killParticipation * 100)}%
                                  </span>
                                  <span className="match-detail-stat-label">
                                    Part. kills
                                  </span>
                                </div>
                              )}
                              {m.damagePerMinute !== null && (
                                <div className="match-detail-stat">
                                  <span className="match-detail-stat-value">
                                    {Math.round(
                                      m.damagePerMinute,
                                    ).toLocaleString()}
                                  </span>
                                  <span className="match-detail-stat-label">
                                    Daño / min
                                  </span>
                                </div>
                              )}
                              <div className="match-detail-stat">
                                <span className="match-detail-stat-value">
                                  {m.totalMinionsKilled}
                                </span>
                                <span className="match-detail-stat-label">
                                  CS
                                </span>
                              </div>
                              {m.teamPosition && (
                                <div className="match-detail-stat">
                                  <span className="match-detail-stat-value">
                                    {POSITION_ES[m.teamPosition] ??
                                      m.teamPosition}
                                  </span>
                                  <span className="match-detail-stat-label">
                                    Posición
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="items-row">
                              {itemIds.map((id, idx) =>
                                id > 0 ? (
                                  <FallbackImage
                                    key={idx}
                                    src={getItemImageUrl(id)}
                                    alt={`item ${id}`}
                                    className="item-icon"
                                  />
                                ) : (
                                  <div
                                    key={idx}
                                    className="item-icon"
                                    style={{ background: "var(--bg3)" }}
                                  />
                                ),
                              )}
                            </div>

                            <div className="teams-grid">
                              <div className="team-block">
                                <div className="team-title blue">
                                  Equipo Azul
                                </div>
                                {blueTeam.map((p, i) => (
                                  <div
                                    key={`${p.championName}-${i}`}
                                    className={`team-player ${p.championName === m.championName ? "is-me" : ""}`}
                                  >
                                    <FallbackImage
                                      src={getChampionImageUrl(p.championName)}
                                      alt={p.championName}
                                      className="team-champ-icon"
                                    />
                                    {p.name || p.championName}
                                  </div>
                                ))}
                              </div>
                              <div className="team-block">
                                <div className="team-title red">
                                  Equipo Rojo
                                </div>
                                {redTeam.map((p, i) => (
                                  <div
                                    key={`${p.championName}-${i}`}
                                    className={`team-player ${p.championName === m.championName ? "is-me" : ""}`}
                                  >
                                    <FallbackImage
                                      src={getChampionImageUrl(p.championName)}
                                      alt={p.championName}
                                      className="team-champ-icon"
                                    />
                                    {p.name || p.championName}
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="empty-state">
                  Este jugador aún no tiene partidas recientes registradas.
                </p>
              )}
            </div>

            {/* Datos principales (Grid 2x2 de la lámina 03. Perfil del jugador) */}
            <div className="sg-card">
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
                      {avgKda ? avgKda.ratio : "—"}
                    </div>
                    {avgKda && (
                      <div className="sg-prof-metric-sub">
                        {avgKda.k} / {avgKda.d} / {avgKda.a}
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
                      {avgKp !== null ? `${avgKp}%` : "—"}
                    </div>
                    <div className="sg-prof-metric-sub">Promedio reciente</div>
                  </div>
                </div>

                <div className="sg-prof-metric-box">
                  <div className="sg-prof-metric-icon purple">💥</div>
                  <div>
                    <div className="sg-prof-metric-label">Daño por minuto</div>
                    <div className="sg-prof-metric-val">
                      {avgDmg !== null ? avgDmg.toLocaleString("es-CL") : "—"}
                    </div>
                    <div className="sg-prof-metric-sub">DPM a campeones</div>
                  </div>
                </div>

                <div className="sg-prof-metric-box">
                  <div className="sg-prof-metric-icon gold">🛡️</div>
                  <div>
                    <div className="sg-prof-metric-label">
                      Súbditos por partida
                    </div>
                    <div className="sg-prof-metric-val">
                      {avgCs !== null ? avgCs : "—"}
                    </div>
                    <div className="sg-prof-metric-sub">CS promedio</div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
