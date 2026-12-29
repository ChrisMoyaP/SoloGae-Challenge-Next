"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import type { TopsResponse, BestDaysResponse, TopEntry, DayDelta } from "@/types/Stats"
import type { CoincidenciasResponse, DuelPair, RecentCoincidenceMatch } from "@/types/Coincidencias"
import { buildPlayerUrl, formatTierEs } from "@/utils/playerUrl"
import { formatCalendarDayMonth, formatEventShortDateTime } from "@/constants/events"
import ResultPill from "@/components/ResultPill"
import { Paged } from "@/components/Pager"
import { Skeleton, useLoading } from "@/components/Skeleton"
import { useChallengesQuery } from "@/hooks/useSharedQueries"
import "./styles.css"

const STAT_CARDS: {
  key: keyof TopsResponse
  title: string
  subtitle: string
  format: (v: number) => string
}[] = [
  { key: "kills",       title: "Kills",       subtitle: "Más asesinatos",        format: (v) => Math.round(v).toString() },
  { key: "deaths",      title: "Muertes",     subtitle: "Más veces eliminado",   format: (v) => Math.round(v).toString() },
  { key: "assists",     title: "Asistencias", subtitle: "Más asistencias",       format: (v) => Math.round(v).toString() },
  { key: "csPerMinute", title: "CS/min",      subtitle: "Farmeo por minuto",     format: (v) => v.toFixed(2) },
  { key: "kda",         title: "KDA",         subtitle: "Kills + Asist. / Muertes", format: (v) => v.toFixed(2) },
]

// Fechas en la zona horaria del torneo (no la del navegador). RF-59, RF-83: helpers centrales.
const formatShortDate = formatCalendarDayMonth
const formatDateTime = formatEventShortDateTime

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = String(seconds % 60).padStart(2, "0")
  return `${m}:${s}`
}

function TopCard({ title, subtitle, entries, format, empty = "Sin datos todavía.", section }: {
  title: string
  subtitle: string
  entries: Omit<TopEntry, "games">[]
  format: (v: number) => string
  empty?: string
  section?: string
}) {
  return (
    <div className="stat-top-card" data-section={section}>
      <div className="stat-top-title">{title}</div>
      <div className="stat-top-subtitle">{subtitle}</div>
      {entries.length === 0 ? (
        <p className="stats-empty">{empty}</p>
      ) : (
        <Paged items={entries} size={3} label={`Páginas de ${title}`} compact>
          {(rows, offset) => (
            <ol className="stat-top-list">
              {rows.map((e, i) => (
                <li key={`${e.gameName}#${e.tagLine}`} className={offset + i === 0 ? "first" : undefined}>
                  <span className="stat-top-rank">{offset + i + 1}</span>
                  <Link href={buildPlayerUrl(e.gameName, e.tagLine)} className="stat-top-alias">{e.alias}</Link>
                  <span className="stat-top-value">{format(e.value)}</span>
                </li>
              ))}
            </ol>
          )}
        </Paged>
      )}
    </div>
  )
}

function DayDeltaRow({ entry, positive }: { entry: DayDelta; positive: boolean }) {
  return (
    <li className="day-delta-row">
      <span className="day-delta-alias">{entry.alias}</span>
      <span className="day-delta-meta">
        {formatShortDate(entry.date)} · {formatTierEs(entry.tier, entry.rank)} · {entry.lp} LP
      </span>
      <span className={`day-delta-value ${positive ? "up" : "down"}`}>
        {positive ? "+" : ""}{entry.delta}
      </span>
    </li>
  )
}

function DuelCard({ duel }: { duel: DuelPair }) {
  const total = duel.winsA + duel.winsB
  const pctA = total > 0 ? (duel.winsA / total) * 100 : 50
  const neverFaced = total === 0

  return (
    <div className="duel-card">
      <div className="duel-row">
        <span className="duel-alias left">{duel.aliasA}</span>
        {neverFaced ? (
          <span className="duel-score muted">nunca enfrentados</span>
        ) : (
          <span className="duel-score">{duel.winsA} - {duel.winsB}</span>
        )}
        <span className="duel-alias right">{duel.aliasB}</span>
      </div>
      {!neverFaced && (
        <div className="duel-bar-wrap">
          <div className="duel-bar-fill" style={{ width: `${pctA}%` }} />
        </div>
      )}
      {duel.sameTeamCount > 0 && (
        <div className="duel-caption">
          {duel.sameTeamCount} partida{duel.sameTeamCount !== 1 ? "s" : ""} en el mismo equipo
        </div>
      )}
    </div>
  )
}

function RecentMatchCard({ match }: { match: RecentCoincidenceMatch }) {
  return (
    <div className="recent-match-card">
      <div className="recent-match-header">
        <span className="recent-match-date">{formatDateTime(match.gameStartTimestamp)}</span>
        <span className="recent-match-duration">{formatDuration(match.duration)}</span>
        <span className={`recent-match-tag ${match.sameTeam ? "same" : "vs"}`}>
          {match.sameTeam ? "MISMO EQUIPO" : "ENFRENTADOS"}
        </span>
      </div>
      <div className="recent-match-players">
        {match.players.map((p) => (
          <div key={p.alias} className={`recent-match-player ${p.win ? "win" : "loss"}`}>
            <span className="recent-match-player-alias">{p.alias}</span>
            <span className="recent-match-player-champ">{p.championName}</span>
            <span className="recent-match-player-kda">{p.kills}/{p.deaths}/{p.assists}</span>
            <ResultPill win={p.win} duration={match.duration} />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function StatsPage() {
  const [tops, setTops] = useState<TopsResponse | null>(null)
  const [bestDays, setBestDays] = useState<BestDaysResponse | null>(null)
  const [coincidencias, setCoincidencias] = useState<CoincidenciasResponse | null>(null)
  const [daysTab, setDaysTab] = useState<"subidas" | "bajadas">("subidas")
  const [loading, setLoading] = useState(true)
  const challenges = useChallengesQuery()
  const showSkeleton = useLoading(loading)
  useLoading(challenges.isLoading)
  const perfect = useMemo(
    () => (challenges.data?.players ?? [])
      .filter((p) => p.perfectGames > 0)
      .sort((a, b) => b.perfectGames - a.perfectGames || (b.perfectRate ?? 0) - (a.perfectRate ?? 0) || a.alias.localeCompare(b.alias, "es"))
      .slice(0, 5)
      .map((p) => ({ ...p, value: p.perfectGames })),
    [challenges.data],
  )

  useEffect(() => {
    Promise.all([
      fetch("/api/stats/tops").then((r) => (r.ok ? r.json() as Promise<TopsResponse> : null)),
      fetch("/api/stats/best-days").then((r) => (r.ok ? r.json() as Promise<BestDaysResponse> : null)),
      fetch("/api/estadisticas/coincidencias").then((r) => (r.ok ? r.json() as Promise<CoincidenciasResponse> : null)),
    ])
      .then(([t, d, c]) => {
        if (t) setTops(t)
        if (d) setBestDays(d)
        if (c) setCoincidencias(c)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  if (showSkeleton) {
    return (
      <div className="stats-page" data-testid="stats-skeleton">
        <section className="stats-section sg-parchment">
          <h2 className="stats-section-title">Tops</h2>
          <Skeleton rows={STAT_CARDS.length + 1} height="195px" className="sk-columns" />
        </section>
        <section className="stats-section sg-parchment">
          <h2 className="stats-section-title">Mejores días</h2>
          <Skeleton rows={6} height="2.4rem" />
        </section>
        <section className="stats-section sg-parchment">
          <h2 className="stats-section-title">Coincidencias</h2>
          <Skeleton rows={3} height="6rem" />
        </section>
      </div>
    )
  }

  const activeDays = daysTab === "subidas" ? bestDays?.subidas ?? [] : bestDays?.bajadas ?? []

  return (
    <div className="stats-page">
      <section className="stats-section sg-parchment">
        <h2 className="stats-section-title">Tops</h2>
        <div className="stat-top-grid">
          {STAT_CARDS.map((card) => (
            <TopCard
              key={card.key}
              title={card.title}
              subtitle={card.subtitle}
              entries={tops?.[card.key] ?? []}
              format={card.format}
            />
          ))}
          <TopCard
            title="KDA perfecto"
            subtitle="Partidas con 0 muertes"
            entries={perfect}
            format={String}
            empty={challenges.isLoading ? "Cargando…" : challenges.isError ? "No se pudo cargar." : "Aún no hay partidas con KDA perfecto."}
            section="perfect-games"
          />
        </div>
      </section>

      <section className="stats-section sg-parchment">
        <h2 className="stats-section-title">
          Mejores días
          <span className="stats-section-hint">Mayor variación de rango en un solo día</span>
        </h2>

        <div className="day-tabs">
          <button
            className={`day-tab${daysTab === "subidas" ? " active" : ""}`}
            onClick={() => setDaysTab("subidas")}
          >
            Mayores subidas
          </button>
          <button
            className={`day-tab${daysTab === "bajadas" ? " active" : ""}`}
            onClick={() => setDaysTab("bajadas")}
          >
            Mayores bajadas
          </button>
        </div>

        {activeDays.length === 0 ? (
          <p className="stats-empty">Todavía no hay suficientes días de historial para calcular esto.</p>
        ) : (
          <Paged key={daysTab} items={activeDays} size={5} label="Páginas de mejores días" compact>
            {(rows) => (
              <ol className="day-delta-list">
                {rows.map((entry) => (
                  <DayDeltaRow key={`${entry.alias}-${entry.date}`} entry={entry} positive={daysTab === "subidas"} />
                ))}
              </ol>
            )}
          </Paged>
        )}
        <p className="stats-footnote">Diferencia de puntaje de rango entre el registro de un día y el del día anterior.</p>
      </section>

      <section className="stats-section sg-parchment">
        <h2 className="stats-section-title">
          Coincidencias
          <span className="stats-section-hint">Partidas en las que coincidieron dos o más participantes</span>
        </h2>

        <div className="coincidencias-counter">
          {coincidencias?.totalCoincidencias ?? 0} coincidencias hasta ahora
        </div>

        {coincidencias && coincidencias.duels.length > 0 ? (
          <Paged items={coincidencias.duels} size={6} label="Páginas de duelos" compact>
            {(rows) => (
              <div className="duel-grid">
                {rows.map((duel) => <DuelCard key={`${duel.aliasA}-${duel.aliasB}`} duel={duel} />)}
              </div>
            )}
          </Paged>
        ) : (
          <p className="stats-empty">Todavía no hay coincidencias registradas entre participantes.</p>
        )}

        {coincidencias && coincidencias.recentMatches.length > 0 && (
          <>
            <div className="duel-leaderboard-title" style={{ marginTop: "1.25rem" }}>
              Historial de coincidencias
            </div>
            <Paged items={coincidencias.recentMatches} size={3} label="Páginas de coincidencias" testId="coincidencias-pages">
              {(rows) => (
                <div className="recent-matches-list">
                  {rows.map((m) => <RecentMatchCard key={m.matchId} match={m} />)}
                </div>
              )}
            </Paged>
          </>
        )}
      </section>
    </div>
  )
}
