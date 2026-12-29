"use client"

import { Skeleton } from "@/components/Skeleton"
import { useMemo, useState } from "react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { formatEventShortDateTime, formatEventTime } from "@/constants/events"
import { useIntradaySnapshotsQuery } from "@/hooks/useSharedQueries"
import type { SnapshotPoint } from "@/types/Snapshot"
import { formatTierEs } from "@/utils/playerUrl"
import { divisionLabel, formatRankDelta, rankAxis } from "@/components/RankChart/scale"
import "@/components/RankChart/styles.css"

/**
 * Evolución de rango del perfil (un jugador). Mismas fuentes y criterios que el gráfico de Ranking:
 *  - Diario: rank_snapshots (cierre de cada día; hoy, su último valor).
 *  - Cada 30 min: rank_snapshot_captures vía /api/snapshots/intraday (sin consultar Riot).
 * Eje por división, tooltip con rango/LP y variación en LP del periodo visible.
 */
type Mode = "daily" | "h24" | "h48"

const MODES: { id: Mode; label: string }[] = [
  { id: "daily", label: "Diario" },
  { id: "h24", label: "24 h" },
  { id: "h48", label: "48 h" },
]

interface Point {
  x: string
  value: number
  meta: string
  capturedAt?: string
}

interface Props {
  alias: string
  /** Snapshots diarios del jugador (de /api/snapshots). */
  daily: SnapshotPoint[]
}

function formatDay(date: string): string {
  const [, m, d] = date.split("-")
  return `${d}/${m}`
}

function TrendTooltip({ active, payload, label, intraday }: { active?: boolean; payload?: { payload: Point }[]; label?: string; intraday: boolean }) {
  if (!active || !payload?.length || !label) return null
  const p = payload[0].payload
  return (
    <div style={{ background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "0.5rem 0.75rem", fontSize: 12, color: "var(--text)" }}>
      <div style={{ color: "var(--text-muted)", marginBottom: "0.2rem" }}>{intraday ? formatEventShortDateTime(Date.parse(label)) : formatDay(label)}</div>
      <div style={{ fontWeight: 600, color: "var(--accent)" }}>{p.meta}</div>
      {p.capturedAt && <div style={{ color: "var(--text-muted)" }}>dato de las {formatEventTime(Date.parse(p.capturedAt))}</div>}
    </div>
  )
}

export default function TrendChart({ alias, daily }: Props) {
  const [mode, setMode] = useState<Mode>("daily")
  const intraday = mode !== "daily"
  const query = useIntradaySnapshotsQuery(mode === "h48" ? 48 : 24, intraday)

  const data: Point[] = useMemo(() => {
    if (!intraday) {
      return [...daily]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((s) => ({ x: s.date, value: s.rankValue, meta: `${formatTierEs(s.tier, s.rank)} · ${s.lp} LP` }))
    }
    const mine = query.data?.players.find((p) => p.alias.toLowerCase() === alias.toLowerCase())
    return (mine?.points ?? []).map((pt) => ({
      x: pt.slot,
      value: pt.rankValue,
      meta: `${formatTierEs(pt.tier, pt.rank)} · ${pt.lp} LP`,
      ...(Date.parse(pt.slot) - Date.parse(pt.capturedAt) > 10 * 60_000 ? { capturedAt: pt.capturedAt } : {}),
    }))
  }, [intraday, daily, query.data?.players, alias])

  const values = data.map((d) => d.value)
  const axis = rankAxis(values)
  const delta = formatRankDelta(values)
  const lastSlot = intraday ? data[data.length - 1]?.x : undefined

  let empty: string | null = null
  if (!intraday && data.length === 0) empty = "Aún no hay registros diarios de rango en este torneo."
  else if (!intraday && data.length === 1) empty = "Solo hay un registro diario de rango. Usa la vista de 24 h para ver las capturas cada 30 minutos."
  else if (intraday && query.isError && data.length === 0) empty = "No se pudieron cargar las capturas. Intenta nuevamente más tarde."
  else if (intraday && data.length === 0) empty = "Aún no hay capturas cada 30 minutos en este periodo."

  return (
    <div data-testid="player-rank-trend" data-mode={mode}>
      <div className="sg-section-header">
        <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
          Evolución de rango
        </h2>
        <div className="rc-header-actions">
          <div className="rc-segment" role="group" aria-label="Vista de la evolución de rango">
            {MODES.map((m) => (
              <button key={m.id} type="button" className={`rc-seg-btn${mode === m.id ? " active" : ""}`} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                {m.label}
              </button>
            ))}
          </div>
          <span className="sg-badge sg-badge-teal" data-testid="player-trend-delta" title="Variación entre el primer y el último punto visible (100 LP = una división)">
            {delta}
          </span>
        </div>
      </div>
      <p className="rc-note">
        {intraday
          ? `Capturas cada 30 min${lastSlot ? ` · última ${formatEventTime(Date.parse(lastSlot))}` : ""}. Se actualiza sola.`
          : "Un punto por día: el último valor registrado ese día."}
      </p>

      <div style={{ width: "100%", height: 210 }}>
        {intraday && query.isLoading ? (
          <Skeleton height="210px" />
        ) : empty ? (
          <p className="empty-state">{empty}</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="sgTealGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="var(--bronze)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="x"
                tickFormatter={(v: string) => (intraday ? formatEventTime(Date.parse(v)) : formatDay(v))}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                minTickGap={intraday ? 24 : 5}
              />
              <YAxis
                domain={axis.domain}
                ticks={axis.ticks}
                allowDataOverflow
                tickFormatter={divisionLabel}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={68}
              />
              <Tooltip content={<TrendTooltip intraday={intraday} />} />
              <Area
                type={intraday ? "linear" : "monotone"}
                dataKey="value"
                name="Rango"
                stroke="var(--accent)"
                strokeWidth={2.5}
                fill="url(#sgTealGrad)"
                baseValue={axis.domain[0]}
                dot={{ r: intraday ? 2 : 3, fill: "var(--accent)" }}
                isAnimationActive={!intraday}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  )
}
