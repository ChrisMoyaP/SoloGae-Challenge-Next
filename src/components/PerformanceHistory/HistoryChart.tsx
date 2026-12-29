"use client"

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import type { PerformanceBucket } from "@/lib/history/performanceSeries"
import { formatKda } from "@/utils/kda"

export type HistoryMetric = "games" | "winrate" | "kda" | "streak"

const STATUS_TEXT: Record<PerformanceBucket["status"], string> = {
  played: "",
  no_games: "Sin partidas",
  no_data: "Sin información",
}

interface TooltipProps {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: unknown }>
  metric: HistoryMetric
}

function HistoryTooltip({ active, payload, metric }: TooltipProps) {
  const b = active ? (payload?.[0]?.payload as PerformanceBucket | undefined) : undefined
  if (!b) return null
  return (
    <div className="ph-tooltip">
      <div className="ph-tooltip-date">{b.fullLabel}</div>
      {b.status !== "played" ? (
        <div className="ph-tooltip-muted">{STATUS_TEXT[b.status]}</div>
      ) : (
        <>
          {metric === "games" && <div>{b.games} partidas · {b.wins}V / {b.losses}D</div>}
          {metric === "winrate" && (
            <>
              <div>Win rate: {Math.round(b.winrate ?? 0)}% ({b.games} partidas)</div>
              <div className="ph-tooltip-muted">Acumulado: {Math.round(b.cumWinrate ?? 0)}% ({b.cumGames} partidas)</div>
            </>
          )}
          {metric === "kda" && (
            <>
              <div>KDA: {formatKda(b.kda ?? 0)} ({b.kills}/{b.deaths}/{b.assists})</div>
              <div className="ph-tooltip-muted">Acumulado: {formatKda(b.cumKda ?? 0)} ({b.cumGames} partidas)</div>
            </>
          )}
          {metric === "streak" && (
            <>
              <div>Racha al cierre: {b.streak}</div>
              <div className="ph-tooltip-muted">Mejor racha: {b.bestStreak} · {b.games} partidas</div>
            </>
          )}
        </>
      )}
    </div>
  )
}

const AXIS = { fill: "var(--text-muted)", fontSize: 11 }

export default function HistoryChart({ data, metric }: { data: PerformanceBucket[]; metric: HistoryMetric }) {
  // Intervalos sin información no se dibujan (null) para no confundirlos con 0.
  const chartData = data.map((b) => ({
    ...b,
    winsV: b.status === "no_data" ? null : b.wins,
    lossesV: b.status === "no_data" ? null : b.losses,
    cumWinrateV: b.status === "no_data" ? null : b.cumWinrate,
    cumKdaV: b.status === "no_data" ? null : b.cumKda,
    streakV: b.status === "no_data" ? null : b.streak,
    bestStreakV: b.status === "no_data" ? null : b.bestStreak,
  }))
  const interval = data.length > 16 ? Math.ceil(data.length / 12) - 1 : 0

  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval={interval} minTickGap={4} />
        <YAxis
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          allowDecimals={metric === "kda"}
          domain={metric === "winrate" ? [0, 100] : [0, "auto"]}
          unit={metric === "winrate" ? "%" : undefined}
        />
        <Tooltip content={(props) => <HistoryTooltip active={props.active} payload={props.payload} metric={metric} />} cursor={{ fill: "color-mix(in srgb, var(--text) 4%, transparent)" }} />
        {metric === "games" && (
          <>
            <Bar dataKey="winsV" name="Victorias" stackId="g" fill="var(--win-fill)" radius={[0, 0, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="lossesV" name="Derrotas" stackId="g" fill="var(--loss-fill)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </>
        )}
        {metric === "winrate" && (
          <>
            <Bar dataKey="winrate" name="Win rate del intervalo" fill="color-mix(in srgb, var(--accent) 35%, transparent)" isAnimationActive={false} />
            <Line dataKey="cumWinrateV" name="Win rate acumulado" stroke="var(--accent)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
          </>
        )}
        {metric === "kda" && (
          <>
            <Bar dataKey="kda" name="KDA del intervalo" fill="color-mix(in srgb, var(--bronze) 45%, transparent)" isAnimationActive={false} />
            <Line dataKey="cumKdaV" name="KDA acumulado" stroke="var(--gold)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
          </>
        )}
        {metric === "streak" && (
          <>
            <Line type="stepAfter" dataKey="streakV" name="Racha" stroke="var(--gold)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="bestStreakV" name="Mejor racha" stroke="var(--accent)" strokeDasharray="4 3" strokeWidth={1.5} dot={false} connectNulls={false} isAnimationActive={false} />
          </>
        )}
      </ComposedChart>
    </ResponsiveContainer>
  )
}
