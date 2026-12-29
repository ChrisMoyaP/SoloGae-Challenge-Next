"use client"

import { Skeleton, useLoading } from "@/components/Skeleton"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ReferenceArea,
  CartesianGrid,
  ResponsiveContainer,
} from "recharts"
import type { PlayerSnapshots } from "@/types/Snapshot"
import { useMemo, useState } from "react"
import { formatEventShortDateTime, formatEventTime } from "@/constants/events"
import { useIntradaySnapshotsQuery } from "@/hooks/useSharedQueries"
import { buildDailyData, buildIntradayData, chartValues, withUnranked, type ChartPoint } from "./chartData"
import { fullRankAxis, fullRankLabel, UNRANKED_LABEL, unrankedBand } from "./scale"
import "./styles.css"

interface Props {
  loading?: boolean
  players: PlayerSnapshots[]
  /** Participantes sin rango en SoloQ: se muestran en la franja "Sin clasificar" (si no tienen capturas). */
  unranked?: readonly string[]
}

const NO_UNRANKED: readonly string[] = []

/**
 * Evolución de rango.
 *  - Diario: un punto por día (cierre; el día en curso muestra su último valor).
 *  - Cada 30 min: las capturas que el snapshot programado ya guarda (:00 y :30), últimas 24/48 h.
 * Ninguna vista consulta Riot ni interpola LP. El eje Y muestra todas las divisiones, de Sin clasificar a Challenger.
 */
type Mode = "daily" | "h24" | "h48"

const COLORS = [
  "#E5C271", "#2FC4C6", "#F0716B", "#7FB2E5", "#3DBE8F",
  "#E0944A", "#B79CE0", "#EBE3CD", "#E586AC", "#9CC75F",
  "#C08552", "#6C8CF5", "#A8B8C4",
]

const MODES: { id: Mode; label: string }[] = [
  { id: "daily", label: "Diario" },
  { id: "h24", label: "Cada 30 min · 24 h" },
  { id: "h48", label: "48 h" },
]

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-")
  return `${d}/${m}/${y}`
}

interface PayloadEntry {
  name: string
  color: string
  payload: Record<string, unknown>
}

interface CustomTooltipProps {
  active?: boolean
  payload?: PayloadEntry[]
  label?: string
  intraday: boolean
}

function CustomTooltip({ active, payload, label, intraday }: CustomTooltipProps) {
  if (!active || !payload?.length) return null

  return (
    <div
      style={{
        background: "var(--bg3)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius)",
        padding: "0.65rem 0.9rem",
        fontSize: 12,
      }}
    >
      <p style={{ color: "var(--text-muted)", margin: "0 0 0.4rem" }}>
        {label ? (intraday ? formatEventShortDateTime(Date.parse(label)) : formatDate(label)) : ""}
      </p>
      {payload.map((entry) => {
        const meta = entry.payload[`${entry.name}_meta`] as string | undefined
        const capturedAt = entry.payload[`${entry.name}_capturedAt`] as string | undefined
        return (
          <div key={entry.name} style={{ color: entry.color, marginBottom: "0.2rem" }}>
            <span style={{ fontWeight: 600 }}>{entry.name}</span>
            {meta && <span style={{ color: "var(--text)", marginLeft: "0.5rem" }}>{meta}</span>}
            {capturedAt && (
              <span style={{ color: "var(--text-muted)", marginLeft: "0.4rem" }}>
                (dato de las {formatEventTime(Date.parse(capturedAt))})
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default function RankChart({ players, unranked = NO_UNRANKED, loading }: Props) {
  const showSkeleton = useLoading(loading)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [mode, setMode] = useState<Mode>("daily")
  const intraday = mode !== "daily"
  const intradayQuery = useIntradaySnapshotsQuery(mode === "h48" ? 48 : 24, intraday)

  function toggleSeries(alias: string) {
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(alias)) next.delete(alias)
      else next.add(alias)
      return next
    })
  }

  // Mismo orden (y color) de jugadores en ambas vistas.
  const rankedAliases = useMemo(() => {
    const set = new Set(players.map((p) => p.alias))
    for (const p of intradayQuery.data?.players ?? []) set.add(p.alias)
    return [...set]
  }, [players, intradayQuery.data?.players])

  // Los sin clasificar van al final para no cambiar el color de los demás.
  const unrankedAliases = useMemo(() => unranked.filter((a) => !rankedAliases.includes(a)), [unranked, rankedAliases])
  const aliases = useMemo(() => [...rankedAliases, ...unrankedAliases], [rankedAliases, unrankedAliases])

  const rankedData: ChartPoint[] = useMemo(
    () => (intraday ? buildIntradayData(intradayQuery.data?.players ?? []) : buildDailyData(players)),
    [intraday, intradayQuery.data?.players, players],
  )
  const axis = useMemo(
    () => fullRankAxis(chartValues(rankedData, rankedAliases.filter((a) => !hidden.has(a)))),
    [rankedData, rankedAliases, hidden],
  )
  const allHidden = aliases.every((a) => hidden.has(a))
  const visibleUnranked = useMemo(() => unrankedAliases.filter((a) => !hidden.has(a)), [unrankedAliases, hidden])
  const band = useMemo(
    () => unrankedBand(axis.domain, visibleUnranked.length),
    [axis, visibleUnranked],
  )
  const chartData = useMemo(
    () => withUnranked(rankedData, visibleUnranked, band.values, UNRANKED_LABEL),
    [rankedData, visibleUnranked, band],
  )
  const lastSlot = intraday ? chartData[chartData.length - 1]?.x : undefined

  if (showSkeleton) return <div className="sg-card"><Skeleton height="var(--sk-rank-chart)" /></div>

  if (!players.length) {
    return (
      <div className="sg-card">
        <p style={{ color: "var(--text-muted)", textAlign: "center", fontSize: 14 }}>
          No hay snapshots de rank todavía.
        </p>
      </div>
    )
  }

  return (
    <div className="sg-card rc-card" data-testid="rank-chart" data-mode={mode}>
      <div className="sg-section-header">
        <h2 className="sg-section-title" style={{ fontSize: "1rem" }}>
          Evolución de rango
        </h2>
        <div className="rc-header-actions">
          <div className="rc-segment" role="group" aria-label="Vista del gráfico de rango">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`rc-seg-btn${mode === m.id ? " active" : ""}`}
                aria-pressed={mode === m.id}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <span className="sg-badge sg-badge-teal" data-testid="rank-chart-badge">
            {intraday ? (lastSlot ? `Última captura ${formatEventTime(Date.parse(lastSlot))}` : "Cada 30 min") : "Histórico"}
          </span>
        </div>
      </div>

      <div className="rc-note-row">
        <p className="rc-note">
          {intraday
            ? "Capturas cada 30 minutos (a los :00 y :30, hora de Chile). Se actualiza sola."
            : "Un punto por día: el último valor registrado ese día (el de hoy se actualiza cada 30 minutos)."}
        </p>
        <button type="button" className="sg-btn-ghost rc-toggle-all" onClick={() => setHidden(new Set(allHidden ? [] : aliases))}>
          {allHidden ? "Marcar todo" : "Desmarcar todo"}
        </button>
      </div>

      {intraday && intradayQuery.isLoading ? (
        <Skeleton height="330px" />
      ) : intraday && intradayQuery.isError && chartData.length === 0 ? (
        <p className="empty-state" style={{ minHeight: 330 }}>No se pudieron cargar las capturas. Intenta nuevamente más tarde.</p>
      ) : intraday && chartData.length === 0 ? (
        <p className="empty-state" style={{ minHeight: 330 }}>Aún no hay capturas cada 30 minutos en este periodo.</p>
      ) : (
        <div className="rc-plot">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 4, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="x"
                tickFormatter={(v: string) => (intraday ? formatEventTime(Date.parse(v)) : formatDate(v))}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: "var(--border)" }}
                minTickGap={intraday ? 24 : 5}
              />
              <YAxis
                domain={[band.bottom, axis.domain[1]]}
                ticks={[band.middle, ...axis.ticks]}
                allowDataOverflow
                tickFormatter={fullRankLabel}
                minTickGap={0}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={108}
              />
              <ReferenceArea y1={band.bottom} y2={axis.domain[0]} fill="var(--text-muted)" fillOpacity={0.07} stroke="none" />
              <Tooltip content={<CustomTooltip intraday={intraday} />} />
              <Legend
                wrapperStyle={{
                  color: "var(--text)",
                  fontSize: 12,
                  paddingTop: "0.75rem",
                  cursor: "pointer",
                }}
                onClick={(e) => {
                  if (typeof e.value === "string") toggleSeries(e.value)
                }}
                formatter={(value) => (
                  <span
                    style={{
                      color: hidden.has(value as string) ? "var(--text-muted)" : "var(--text)",
                      textDecoration: hidden.has(value as string) ? "line-through" : "none",
                    }}
                  >
                    {value}
                  </span>
                )}
              />
              {aliases.map((alias, i) => (
                <Line
                  key={alias}
                  type={intraday ? "linear" : "monotone"}
                  dataKey={alias}
                  stroke={COLORS[i % COLORS.length]}
                  strokeWidth={2}
                  strokeDasharray={unrankedAliases.includes(alias) ? "6 5" : undefined}
                  dot={unrankedAliases.includes(alias) ? false : { r: intraday ? 2 : 3, fill: COLORS[i % COLORS.length] }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                  hide={hidden.has(alias)}
                  isAnimationActive={!intraday}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
