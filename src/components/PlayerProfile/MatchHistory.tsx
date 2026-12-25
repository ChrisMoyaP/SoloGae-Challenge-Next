"use client"

import { useMemo, useState } from "react"
import { usePlayerMatchesQuery } from "@/hooks/useSharedQueries"
import MatchCard from "@/components/MatchCard"
import { mergeMatchPages } from "./matchPages"

interface Props {
  gameName: string
  tagLine: string
  getRuneIcon: (perkId: number | null) => string | null
}

/**
 * OBS-07 — Pestaña Historial: todas las partidas del torneo guardadas en Neon, de 10 en 10.
 * "Cargar más partidas" pide la página siguiente; se oculta cuando no quedan resultados.
 */
export default function MatchHistory({ gameName, tagLine, getRuneIcon }: Props) {
  const query = usePlayerMatchesQuery(gameName, tagLine, true)
  const { matches, total } = useMemo(() => mergeMatchPages(query.data?.pages), [query.data?.pages])
  const [expanded, setExpanded] = useState<string | null>(null)

  return (
    <section className="sg-card" style={{ marginBottom: "1.25rem" }} data-testid="match-history">
      <div className="sg-section-header">
        <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
          Historial de partidas
        </h2>
        {query.isSuccess && total > 0 && (
          <span className="sg-badge" data-testid="match-history-count" aria-live="polite">
            {matches.length} de {total} partidas
          </span>
        )}
      </div>

      {query.isLoading ? (
        <p className="empty-state">Cargando historial…</p>
      ) : query.isError && matches.length === 0 ? (
        <p className="empty-state">No se pudo cargar el historial. Intenta nuevamente más tarde.</p>
      ) : matches.length === 0 ? (
        <p className="empty-state">Este jugador aún no tiene partidas registradas en el torneo.</p>
      ) : (
        <>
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
          {query.isFetchNextPageError && (
            <p className="empty-state">No se pudieron cargar más partidas. Intenta nuevamente.</p>
          )}
          {query.hasNextPage && (
            <div style={{ display: "flex", justifyContent: "center", marginTop: "1rem" }}>
              <button
                type="button"
                className="sg-btn-ghost"
                data-testid="match-history-more"
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {query.isFetchingNextPage ? "Cargando…" : "Cargar más partidas"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
