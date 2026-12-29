"use client"

import { ChunkSkeleton, Skeleton, useLoading } from "@/components/Skeleton"
import dynamic from "next/dynamic"
import { useEffect, useMemo, useState } from "react"
import { getEventConfig, toEventDateString } from "@/constants/events"
import { calcWinrate } from "@/utils/CalcWinrate"
import SyncStatus from "@/components/SyncStatus"
import { usePlayerHistoryQuery } from "@/hooks/useSharedQueries"
import {
  buildPerformanceSeries,
  defaultGranularity,
  resolvePeriodRange,
  type Granularity,
  type PeriodPreset,
} from "@/lib/history/performanceSeries"
import { calcKda, formatKda } from "@/utils/kda"
import type { HistoryMetric } from "./HistoryChart"
import "./styles.css"

const HistoryChart = dynamic(() => import("./HistoryChart"), {
  ssr: false,
  loading: () => <ChunkSkeleton height="230px" />,
})

const PERIODS: { id: PeriodPreset; label: string }[] = [
  { id: "24h", label: "24 h" },
  { id: "7d", label: "7 días" },
  { id: "30d", label: "30 días" },
  { id: "event", label: "Torneo" },
  { id: "date", label: "Fecha" },
]

const METRICS: { id: HistoryMetric; label: string }[] = [
  { id: "games", label: "Partidas" },
  { id: "winrate", label: "Win rate" },
  { id: "kda", label: "KDA" },
  { id: "streak", label: "Racha" },
]

/**
 * Evolución del rendimiento reconstruida desde las partidas almacenadas (RF-58, RF-59).
 * Cambiar periodo, granularidad o métrica recalcula en el cliente sin volver a pedir datos.
 */
export default function PerformanceHistory({ gameName, tagLine }: { gameName: string; tagLine: string }) {
  const history = usePlayerHistoryQuery(gameName, tagLine)
  const event = getEventConfig()
  // Dependencias numéricas: getEventConfig() crea objetos Date nuevos en cada render (auditoría #7).
  const eventStartMs = event.start.getTime()
  const eventEndMs = event.end.getTime()
  const eventRange = useMemo(() => ({ fromMs: eventStartMs, toMs: eventEndMs }), [eventStartMs, eventEndMs])

  const [period, setPeriod] = useState<PeriodPreset>("event")
  const [granularity, setGranularity] = useState<Granularity>("day")
  const [metric, setMetric] = useState<HistoryMetric>("games")
  const [date, setDate] = useState<string>("")
  // Hora actual fijada al montar (evita diferencias entre servidor y cliente).
  const [nowMs, setNowMs] = useState<number | null>(null)
  useEffect(() => setNowMs(Date.now()), [])

  const loading = useLoading(history.isLoading || nowMs === null)
  const minDate = toEventDateString(event.start)
  const maxDate = toEventDateString(new Date(Math.min(nowMs ?? eventRange.fromMs, eventRange.toMs - 1)))

  // Fecha por defecto: el último día con partidas o, si no hay, el último día disponible.
  useEffect(() => {
    if (date || nowMs === null || !history.data) return
    const lastTs = history.data.matches.reduce((max, m) => Math.max(max, m.ts), Number.NEGATIVE_INFINITY)
    setDate(Number.isFinite(lastTs) ? toEventDateString(new Date(lastTs)) : maxDate)
  }, [date, nowMs, history.data, maxDate])

  const series = useMemo(() => {
    if (!history.data || nowMs === null) return []
    return buildPerformanceSeries({
      matches: history.data.matches,
      granularity,
      range: resolvePeriodRange(period, nowMs, eventRange, date),
      event: eventRange,
      nowMs,
      lastSyncMs: history.data.lastSyncMs,
    })
  }, [history.data, granularity, period, date, nowMs, eventRange])

  const totals = useMemo(() => {
    const played = series.filter((b) => b.status === "played")
    const games = played.reduce((s, b) => s + b.games, 0)
    const wins = played.reduce((s, b) => s + b.wins, 0)
    const k = played.reduce((s, b) => s + b.kills, 0)
    const d = played.reduce((s, b) => s + b.deaths, 0)
    const a = played.reduce((s, b) => s + b.assists, 0)
    return {
      games,
      wins,
      losses: games - wins,
      winrate: games > 0 ? calcWinrate(wins, games - wins) : null,
      kda: games > 0 ? calcKda({ kills: k, deaths: d, assists: a }) : null,
      noData: series.filter((b) => b.status === "no_data").length,
      noGames: series.filter((b) => b.status === "no_games").length,
    }
  }, [series])

  function choosePeriod(p: PeriodPreset) {
    setPeriod(p)
    setGranularity(defaultGranularity(p))
  }

  const unit = (count: number) =>
    granularity === "hour" ? (count === 1 ? "hora" : "horas") : count === 1 ? "día" : "días"

  return (
    <div className="ph" data-testid="performance-history">
      {history.data && <SyncStatus sync={history.data.sync} />}
      <div className="ph-controls">
        <div className="ph-segment" role="group" aria-label="Periodo">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`ph-seg-btn${period === p.id ? " active" : ""}`}
              aria-pressed={period === p.id}
              onClick={() => choosePeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        {period === "date" && (
          <label className="ph-date">
            <span className="sr-only">Fecha específica</span>
            <input
              type="date"
              value={date}
              min={minDate}
              max={maxDate}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              aria-label="Fecha específica"
            />
          </label>
        )}

        <div className="ph-segment" role="group" aria-label="Granularidad">
          <button type="button" className={`ph-seg-btn${granularity === "hour" ? " active" : ""}`} aria-pressed={granularity === "hour"} onClick={() => setGranularity("hour")}>
            Por hora
          </button>
          <button type="button" className={`ph-seg-btn${granularity === "day" ? " active" : ""}`} aria-pressed={granularity === "day"} onClick={() => setGranularity("day")}>
            Por día
          </button>
        </div>

        <select className="ph-select" value={metric} onChange={(e) => setMetric(e.target.value as HistoryMetric)} aria-label="Métrica">
          {METRICS.map((m) => (
            <option key={m.id} value={m.id}>{m.label}</option>
          ))}
        </select>
      </div>

      {loading || nowMs === null ? (
        <Skeleton height="270px" />
      ) : history.isError || !history.data ? (
        <p className="ph-empty">No se pudo cargar el historial de partidas.</p>
      ) : (
        <>
          <div className="ph-summary">
            <span><strong>{totals.games}</strong> partidas</span>
            <span><strong>{totals.wins}</strong>V / <strong>{totals.losses}</strong>D</span>
            <span>WR <strong>{totals.winrate !== null ? `${totals.winrate}%` : "—"}</strong></span>
            <span>KDA <strong>{totals.kda !== null ? formatKda(totals.kda) : "—"}</strong></span>
          </div>
          {totals.games === 0 ? (
            <p className="ph-empty">
              {history.data.matches.length === 0
                ? "Aún no hay partidas registradas en el torneo para este jugador."
                : "Sin partidas en el periodo seleccionado."}
            </p>
          ) : null}
          <div className="ph-chart">
            <HistoryChart data={series} metric={metric} />
          </div>
          <p className="ph-legend">
            Hora de Chile (America/Santiago). Datos reconstruidos desde la fecha real de cada partida.
            {totals.noGames > 0 && ` ${totals.noGames} ${unit(totals.noGames)} sin partidas.`}
            {totals.noData > 0 && ` ${totals.noData} ${unit(totals.noData)} sin información (fuera del torneo o aún no sincronizados).`}
          </p>
        </>
      )}
    </div>
  )
}
