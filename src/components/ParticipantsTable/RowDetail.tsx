"use client"

import { formatKda } from "@/utils/kda"
import { useEffect, useMemo, useState } from "react"
import type { PlayerDetail } from "@/types/MatchSummary"
import MatchCard from "@/components/MatchCard"
import { mergeMatchPages } from "@/components/PlayerProfile/matchPages"
import { usePlayerMatchesQuery } from "@/hooks/useSharedQueries"
import { useRuneIcons } from "@/hooks/useRuneIcons"

interface Props {
  gameName: string
  tagLine: string
}

type Tab = "historial" | "stats"

export default function RowDetail({ gameName, tagLine }: Props) {
  const [tab, setTab] = useState<Tab>("historial")
  const [data, setData] = useState<PlayerDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const getRuneIcon = useRuneIcons()
  // Misma consulta (y caché) que la pestaña Historial del perfil.
  const history = usePlayerMatchesQuery(gameName, tagLine, true)
  const { matches, total } = useMemo(() => mergeMatchPages(history.data?.pages), [history.data?.pages])

  // Los promedios solo se piden al abrir su pestaña.
  useEffect(() => {
    if (tab !== "stats") return
    setLoading(true)
    setData(null)
    fetch(
      `/api/participants/detail?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`,
    )
      .then((r) => (r.ok ? (r.json() as Promise<PlayerDetail>) : null))
      .then((d) => {
        if (d) setData(d)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [gameName, tagLine, tab])

  const s = data?.stats

  return (
    <div className="row-detail" onClick={(e) => e.stopPropagation()}>
      <div className="row-detail-tabs">
        <button
          className={`row-detail-tab${tab === "historial" ? " active" : ""}`}
          onClick={() => setTab("historial")}
        >
          Historial
        </button>
        <button
          className={`row-detail-tab${tab === "stats" ? " active" : ""}`}
          onClick={() => setTab("stats")}
        >
          Estadísticas y Elo
        </button>
      </div>

      {tab === "historial" &&
        (history.isLoading ? (
          <div className="row-detail-loading">Cargando...</div>
        ) : history.isError && matches.length === 0 ? (
          <p className="row-detail-empty">No se pudo cargar el historial. Intenta nuevamente más tarde.</p>
        ) : matches.length === 0 ? (
          <p className="row-detail-empty">Sin partidas registradas todavía.</p>
        ) : (
          <div className="row-detail-matches" data-testid="ranking-match-history">
            <div className="match-list">
              {matches.map((m) => (
                <MatchCard
                  key={m.matchId}
                  match={m}
                  expanded={expanded === m.matchId}
                  onToggle={() => setExpanded(expanded === m.matchId ? null : m.matchId)}
                  runeIcon={getRuneIcon(m.keystoneId)}
                />
              ))}
            </div>
            {history.isFetchNextPageError && (
              <p className="row-detail-empty">No se pudieron cargar más partidas. Intenta nuevamente.</p>
            )}
            {history.hasNextPage && (
              <button type="button" className="sg-btn-ghost row-detail-more" disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
                {history.isFetchingNextPage ? "Cargando…" : `Cargar más partidas (${matches.length} de ${total})`}
              </button>
            )}
          </div>
        ))}

      {loading && tab === "stats" && <div className="row-detail-loading">Cargando...</div>}

      {!loading &&
        tab === "stats" &&
        (s && s.games > 0 ? (
          <div className="row-detail-stats-grid">
            <div className="row-stat-card">
              <div className="row-stat-value">{s.games}</div>
              <div className="row-stat-label">Partidas registradas</div>
            </div>
            <div className="row-stat-card">
              <div className="row-stat-value">
                {s.wins}/{s.losses}
              </div>
              <div className="row-stat-label">W/L</div>
            </div>
            <div className="row-stat-card">
              <div className="row-stat-value">
                {s.avgKills.toFixed(1)}/{s.avgDeaths.toFixed(1)}/
                {s.avgAssists.toFixed(1)}
              </div>
              <div className="row-stat-label">
                Promedio por partida · KDA acumulado {formatKda(s.avgKda)}
              </div>
            </div>
            {s.avgCsPerMinute !== null && (
              <div className="row-stat-card">
                <div className="row-stat-value">
                  {s.avgCsPerMinute.toFixed(1)}
                </div>
                <div className="row-stat-label">CS / min</div>
              </div>
            )}
            {s.avgDamagePerMinute !== null && (
              <div className="row-stat-card">
                <div className="row-stat-value">
                  {Math.round(s.avgDamagePerMinute).toLocaleString()}
                </div>
                <div className="row-stat-label">Daño / min</div>
              </div>
            )}
            {s.avgKillParticipation !== null && (
              <div className="row-stat-card">
                <div className="row-stat-value">
                  {Math.round(s.avgKillParticipation * 100)}%
                </div>
                <div className="row-stat-label">Participación de kills</div>
              </div>
            )}
          </div>
        ) : (
          <p className="row-detail-empty">Sin partidas registradas todavía.</p>
        ))}
    </div>
  )
}
