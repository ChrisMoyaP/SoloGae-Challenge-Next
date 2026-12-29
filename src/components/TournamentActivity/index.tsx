"use client"

import { useEffect, useMemo, useState } from "react"
import { Skeleton, useLoading } from "@/components/Skeleton"
import { formatEventDate, getEventConfig } from "@/constants/events"
import { useChallengesQuery, usePlayerHistoryQuery } from "@/hooks/useSharedQueries"
import {
  buildActivityCalendar,
  constantSummary,
  CONSTANT_MIN_GAMES_PER_DAY,
  type CalendarDayStatus,
} from "@/lib/activity"
import { riotIdKey } from "@/lib/challenges"
import { validTournamentMatches, type TournamentMatch } from "@/lib/matchRules"
import "./styles.css"

/**
 * RF-72 — Calendario de constancia del participante en el torneo (perfil).
 * Todo se reconstruye desde las partidas reales (fecha de inicio de cada partida, hora de
 * Chile), aunque se hayan recuperado en una sincronización posterior.
 */
const STATUS_LABEL: Record<CalendarDayStatus, string> = {
  met: "Cumplido (3 o más partidas)",
  partial: "1 o 2 partidas",
  none: "Sin partidas",
  in_progress: "Día en curso",
  unknown: "Información aún no disponible",
  future: "Día futuro",
}

const LEGEND: CalendarDayStatus[] = ["met", "partial", "none", "in_progress", "unknown", "future"]

const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export default function TournamentActivity({ gameName, tagLine }: { gameName: string; tagLine: string }) {
  const history = usePlayerHistoryQuery(gameName, tagLine)
  const challenges = useChallengesQuery()
  const [nowMs, setNowMs] = useState<number | null>(null)
  useEffect(() => setNowMs(Date.now()), [])

  const event = getEventConfig()
  const startMs = event.start.getTime()
  const endMs = event.end.getTime()

  const view = useMemo(() => {
    if (!history.data || nowMs === null) return null
    const cfg = getEventConfig()
    const matches: TournamentMatch[] = history.data.matches.map((m) => ({
      matchId: m.matchId,
      ts: m.ts,
      win: m.win,
      kills: m.kills,
      deaths: m.deaths,
      assists: m.assists,
      championName: m.championName ?? "",
      duration: m.duration ?? null,
      excusedLoss: m.excusedLoss,
      ownRemake: m.ownRemake,
    }))
    const valid = validTournamentMatches(matches, { fromMs: startMs, toMs: endMs })
    return {
      calendar: buildActivityCalendar(valid, cfg, nowMs, history.data.lastSyncMs),
      summary: constantSummary(valid, cfg, nowMs),
    }
  }, [history.data, nowMs, startMs, endMs])

  const loading = useLoading(history.isLoading || challenges.isLoading || nowMs === null)
  const key = riotIdKey(gameName, tagLine)
  const constantStanding = challenges.data?.constant.find((s) => s.key === key)

  if (loading) return <Skeleton height="260px" />
  if (history.isError || !view) return <p className="ta-empty">No se pudo cargar la actividad del torneo.</p>

  const { summary } = view
  const firstWeekday = (new Date(`${view.calendar[0]?.date}T12:00:00Z`).getUTCDay() + 6) % 7 // lunes = 0

  return (
    <div className="ta">
      <div>
        <div className="ta-head">
          <span className="ta-sub">El Constante: días con al menos {CONSTANT_MIN_GAMES_PER_DAY} partidas válidas (hora de Chile)</span>
        </div>

        <dl className="ta-kpis">
          <div><dt>Días cumplidos</dt><dd data-testid="ta-qualified">{summary.qualifiedDays}</dd></div>
          <div><dt>Días transcurridos</dt><dd>{summary.elapsedDays}</dd></div>
          <div><dt>Días restantes</dt><dd>{summary.remainingDays}</dd></div>
          <div><dt>Constancia</dt><dd>{summary.percent !== null ? `${summary.percent.toFixed(0)} %` : "—"}</dd></div>
          <div>
            <dt>Hoy</dt>
            <dd>{summary.todayMissing > 0 ? `Faltan ${summary.todayMissing}` : summary.todayGames >= CONSTANT_MIN_GAMES_PER_DAY ? "Cumplido" : "—"}</dd>
          </div>
          <div>
            <dt>Posición</dt>
            <dd>{constantStanding ? `${constantStanding.position}°${constantStanding.tied ? " (empate)" : ""}` : "—"}</dd>
          </div>
        </dl>

        <div className="ta-weekdays" aria-hidden="true">
          {["L", "M", "X", "J", "V", "S", "D"].map((d) => <span key={d}>{d}</span>)}
        </div>
        <ol className="ta-calendar" aria-label="Calendario de actividad del torneo">
          {Array.from({ length: firstWeekday }).map((_, i) => <li key={`pad-${i}`} className="ta-pad" aria-hidden="true" />)}
          {view.calendar.map((d) => (
            <li
              key={d.date}
              className={`ta-day ta-${d.status}${d.isToday ? " ta-today" : ""}`}
              data-status={d.status}
              title={`${formatEventDate(new Date(`${d.date}T12:00:00-03:00`))}: ${STATUS_LABEL[d.status]}`}
              aria-label={`${shortDate(d.date)}: ${d.status === "future" ? "día futuro" : plural(d.games, "partida", "partidas")}. ${STATUS_LABEL[d.status]}`}
            >
              <span className="ta-date">{shortDate(d.date)}</span>
              <span className="ta-games">{d.status === "future" || (d.status === "unknown" && d.games === 0) ? "·" : d.games}</span>
            </li>
          ))}
        </ol>
        <ul className="ta-legend">
          {LEGEND.map((s) => (
            <li key={s}><span className={`ta-swatch ta-${s}`} aria-hidden="true" />{STATUS_LABEL[s]}</li>
          ))}
        </ul>
      </div>

    </div>
  )
}
