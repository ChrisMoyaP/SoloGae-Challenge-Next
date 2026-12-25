"use client"

import { useEffect, useMemo, useState } from "react"
import { formatEventDate, getEventConfig } from "@/constants/events"
import { useChallengesQuery, usePlayerHistoryQuery } from "@/hooks/useSharedQueries"
import {
  buildActivityCalendar,
  constantSummary,
  CONSTANT_MIN_GAMES_PER_DAY,
  type CalendarDayStatus,
} from "@/lib/activity"
import { riotIdKey } from "@/lib/challenges"
import { streakTimeline, validTournamentMatches, type TournamentMatch } from "@/lib/matchRules"
import { summarizeStreaks } from "@/lib/streaks"
import { countPerfectKdaMatches, formatKda, isPerfectKdaMatch, perfectKdaRate } from "@/utils/kda"
import "./styles.css"

/**
 * RF-68 / RF-69 / RF-72 — Actividad del participante en el torneo (perfil):
 * calendario de constancia, partidas con KDA perfecto e historial de rachas.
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
    const perfect = countPerfectKdaMatches(valid)
    const byChampion = new Map<string, number>()
    for (const m of valid) if (isPerfectKdaMatch(m)) byChampion.set(m.championName, (byChampion.get(m.championName) ?? 0) + 1)
    return {
      calendar: buildActivityCalendar(valid, cfg, nowMs, history.data.lastSyncMs),
      summary: constantSummary(valid, cfg, nowMs),
      games: valid.length,
      perfect,
      perfectRate: perfectKdaRate(perfect, valid.length),
      perfectByChampion: [...byChampion.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      streaks: summarizeStreaks(streakTimeline(matches, { fromMs: startMs, toMs: endMs })),
    }
  }, [history.data, nowMs, startMs, endMs])

  const key = riotIdKey(gameName, tagLine)
  const constantStanding = challenges.data?.constant.find((s) => s.key === key)

  if (history.isError) return <p className="ta-empty">No se pudo cargar la actividad del torneo.</p>
  if (!view) return <p className="ta-empty">Cargando actividad…</p>

  const { summary, streaks } = view
  const firstWeekday = (new Date(`${view.calendar[0]?.date}T12:00:00Z`).getUTCDay() + 6) % 7 // lunes = 0

  return (
    <div className="ta">
      <section aria-labelledby="ta-cal-title">
        <div className="ta-head">
          <h3 id="ta-cal-title" className="ta-title">Calendario de constancia</h3>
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
      </section>

      <div className="ta-split">
        <section aria-labelledby="ta-perfect-title" className="ta-block">
          <h3 id="ta-perfect-title" className="ta-title">Partidas con KDA perfecto</h3>
          <p className="ta-big" data-testid="ta-perfect">{view.perfect}</p>
          <p className="ta-sub">
            {view.perfectRate !== null ? `${view.perfectRate.toFixed(1)} % de ${plural(view.games, "partida válida", "partidas válidas")}` : "Sin partidas válidas"}
            {" · "}0 muertes y al menos un asesinato o asistencia (gane o pierda).
          </p>
          {view.perfectByChampion.length > 0 && (
            <ul className="ta-list">
              {view.perfectByChampion.slice(0, 5).map(([champ, n]) => (
                <li key={champ}><span>{champ}</span><strong>{n}</strong></li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="ta-streak-title" className="ta-block">
          <h3 id="ta-streak-title" className="ta-title">Rachas de victorias</h3>
          <dl className="ta-kpis ta-kpis-3">
            <div><dt>Actual</dt><dd>{streaks.current}</dd></div>
            <div><dt>Mejor</dt><dd data-testid="ta-best-streak">{streaks.best?.length ?? 0}</dd></div>
            <div><dt>Segunda</dt><dd>{streaks.second?.length ?? 0}</dd></div>
          </dl>
          {streaks.history.length === 0 ? (
            <p className="ta-sub">Aún no hay victorias en el torneo.</p>
          ) : (
            <div className="ta-table-wrap">
              <table className="ta-table">
                <thead>
                  <tr><th>Racha</th><th>Desde</th><th>Hasta</th><th className="num">KDA</th><th className="num">Perfectas</th></tr>
                </thead>
                <tbody>
                  {[...streaks.history].sort((a, b) => b.length - a.length || a.startTs - b.startTs).slice(0, 6).map((b) => (
                    <tr key={b.matchIds[0]} className={b === streaks.best ? "ta-best" : undefined}>
                      <td data-label="Racha">{plural(b.length, "victoria", "victorias")}{b.active ? " · activa" : ""}</td>
                      <td data-label="Desde">{formatEventDate(new Date(b.startTs))}</td>
                      <td data-label="Hasta">{formatEventDate(new Date(b.endTs))}</td>
                      <td data-label="KDA" className="num">{formatKda(b.kda)}</td>
                      <td data-label="Perfectas" className="num">{b.perfectGames}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="ta-sub">Los remakes no suman ni cortan la racha, salvo que el participante los provoque por AFK. Una derrota la corta, salvo que la partida se haya rendido por un compañero AFK.</p>
        </section>
      </div>
    </div>
  )
}
