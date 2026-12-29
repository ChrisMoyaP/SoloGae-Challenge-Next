"use client"

import { useMemo } from "react"
import dynamic from "next/dynamic"
import BannerMotto from "@/components/BannerMotto"
import ClosureNotice from "@/components/ClosureNotice"
import ParticipantsTable from "@/components/ParticipantsTable"
import PredictionPanel from "@/components/PredictionPanel"
import { ChunkSkeleton, LoadingGroup, SkeletonText, useLoading } from "@/components/Skeleton"
import { isRateLimited } from "@/lib/clientApi"
import { RANK_CHART_REFRESH_MS, useLeaderboardQuery, usePredictionQuery, useSnapshotsQuery } from "@/hooks/useSharedQueries"
import { getEventConfig } from "@/constants/events"

const RankChart = dynamic(() => import("@/components/RankChart"), {
  ssr: false,
  loading: () => <div className="sg-card"><ChunkSkeleton height="var(--sk-rank-chart)" /></div>,
})

const EMPTY_ROWS: never[] = []
const EMPTY_SNAPSHOTS: never[] = []
const EMPTY_PREDICTIONS: never[] = []

function WinrateDonut({ pct }: { pct: number }) {
  const radius = 22
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(100, pct))
  const offset = circumference - (clamped / 100) * circumference

  return (
    <svg width="58" height="58" viewBox="0 0 58 58" style={{ flexShrink: 0 }}>
      <circle
        cx="29"
        cy="29"
        r={radius}
        fill="none"
        stroke="var(--bg3)"
        strokeWidth="5"
      />
      <circle
        cx="29"
        cy="29"
        r={radius}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="5"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform="rotate(-90 29 29)"
      />
    </svg>
  )
}

function RankingContent() {
  const leaderboard = useLeaderboardQuery()
  const snapshotsQuery = useSnapshotsQuery({ refetchIntervalMs: RANK_CHART_REFRESH_MS })
  const predictionQuery = usePredictionQuery()
  const rows = leaderboard.data ?? EMPTY_ROWS
  const snapshots = snapshotsQuery.data ?? EMPTY_SNAPSHOTS
  const predictions = predictionQuery.data ?? EMPTY_PREDICTIONS
  const loading = useLoading(leaderboard.isLoading)
  const kpi = (value: string | number) => (loading ? <SkeletonText /> : value)

  // Sin rango en SoloQ (cuenta nueva o en posicionamiento): franja "Sin clasificar" del gráfico.
  const unranked = useMemo(() => rows.filter((r) => !r.data.soloQ).map((r) => r.base.alias), [rows])

  const kpis = useMemo(() => {
    const activeCount = rows.filter((p) => p.base.twitch !== "RETIRADO").length
    // Solo partidas del torneo (match_participants dentro del periodo), no la temporada de Riot.
    let totalGames = 0
    let totalWins = 0
    for (const r of rows) {
      totalGames += r.tournament.games
      totalWins += r.tournament.wins
    }
    const globalWr =
      totalGames > 0 ? Number(((totalWins / totalGames) * 100).toFixed(1)) : 0

    return {
      activeCount,
      totalGames,
      totalWins,
      globalWr,
    }
  }, [rows])

  return (
    <main className="sg-container sg-ranking-page">
      {/* ── Header Banner (02. Ranking) ── */}
      <section className="sg-ranking-banner">
        <div>
          <span className="sg-hero-kicker">{getEventConfig().name.toUpperCase()}</span>
          <h1 className="sg-hero-title" style={{ marginBottom: "0.4rem" }}>
            RANKING <span className="accent">GENERAL</span>
          </h1>
          <p className="sg-hero-desc" style={{ marginBottom: 0 }}>
            Consulta la clasificación, el rendimiento y el progreso de los participantes.
          </p>
        </div>

        <BannerMotto
          lines={["COMPETENCIA", "PROGRESO", "COMUNIDAD"]}
          style={{ margin: 0 }}
        />
      </section>

      <ClosureNotice className="sg-closure-notice" />

      {/* ── 4 KPI Cards ── */}
      <section className="sg-kpi-grid">
        <div className="sg-kpi-card">
          <div>
            <div className="sg-kpi-label">Participantes</div>
            <div className="sg-kpi-value">{kpi(kpis.activeCount)}</div>
            <div className="sg-kpi-sub">{getEventConfig().name}</div>
          </div>
        </div>

        <div className="sg-kpi-card">
          <div>
            <div className="sg-kpi-label">Partidas jugadas</div>
            <div className="sg-kpi-value">
              {kpi(kpis.totalGames.toLocaleString("es-CL"))}
            </div>
            <div className="sg-kpi-sub">SoloQ dentro del torneo</div>
          </div>
          <span style={{ fontSize: "1.5rem", color: "var(--accent)" }}>📊</span>
        </div>

        <div className="sg-kpi-card">
          <div>
            <div className="sg-kpi-label">Victorias totales</div>
            <div className="sg-kpi-value">
              {kpi(kpis.totalWins.toLocaleString("es-CL"))}
            </div>
            <div className="sg-kpi-sub">Suma de todos los participantes</div>
          </div>
          <span style={{ fontSize: "1.5rem", color: "var(--accent)" }}>📈</span>
        </div>

        <div className="sg-kpi-card">
          <div>
            <div className="sg-kpi-label">Tasa de victorias</div>
            <div className="sg-kpi-value">{kpi(`${kpis.globalWr}%`)}</div>
            <div className="sg-kpi-sub">Promedio de los participantes</div>
          </div>
          <WinrateDonut pct={kpis.globalWr} />
        </div>
      </section>

      {/* ── Tabla de Clasificación con Filtros ── */}
      <section>
        <ParticipantsTable
          rows={rows}
          loading={leaderboard.isLoading}
          onReload={() => void leaderboard.refetch()}
        />
      </section>

      {/* ── Gráfico de Progreso y Predicción ── */}
      <section className="bottom-panels">
        <div className="sg-rank-chart-col">
          <RankChart players={snapshots} unranked={unranked} loading={snapshotsQuery.isLoading} />
          {snapshotsQuery.isError && (
            <p style={{ color: "var(--text-muted)", fontSize: "0.85rem", textAlign: "center" }}>
              {isRateLimited(snapshotsQuery.error)
                ? "Mostrando el último historial disponible; se actualizará cuando termine el límite de solicitudes."
                : "El historial de rango no está disponible temporalmente."}
            </p>
          )}
        </div>
        <PredictionPanel entries={predictions} loading={predictionQuery.isLoading} />
      </section>
    </main>
  )
}

export default function RankingPage() {
  return <LoadingGroup><RankingContent /></LoadingGroup>
}
