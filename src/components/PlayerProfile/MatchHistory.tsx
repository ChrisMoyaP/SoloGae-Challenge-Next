"use client"

import { useRef, useState } from "react"
import { PLAYER_MATCHES_PAGE_SIZE, usePlayerMatchesQuery } from "@/hooks/useSharedQueries"
import { Skeleton, useLoading } from "@/components/Skeleton"
import MatchCard from "@/components/MatchCard"
import { Pager } from "@/components/Pager"

interface Props {
  gameName: string
  tagLine: string
  getRuneIcon: (perkId: number | null) => string | null
}

/**
 * OBS-07 — Pestaña Historial: todas las partidas del torneo guardadas en Neon, de 10 en 10.
 * El paginador reemplaza la página visible; se oculta si todo cabe en una.
 */
export default function MatchHistory({ gameName, tagLine, getRuneIcon }: Props) {
  const [page, setPage] = useState(1)
  const query = usePlayerMatchesQuery(gameName, tagLine, page)
  const loading = useLoading(query.isLoading)
  const matches = query.data?.matches ?? []
  const total = query.data?.total ?? 0
  const offset = query.data?.offset ?? 0
  const totalPages = Math.ceil(total / PLAYER_MATCHES_PAGE_SIZE)
  const [expanded, setExpanded] = useState<string | null>(null)

  // Conserva el alto de la lista: una última página más corta no debe mover la pantalla ni el paginador.
  const listRef = useRef<HTMLDivElement>(null)
  const [minHeight, setMinHeight] = useState<number>()

  function goTo(next: number) {
    if (!expanded) setMinHeight(listRef.current?.getBoundingClientRect().height)
    setPage(next)
    setExpanded(null)
  }

  return (
    <section className="sg-card sg-parchment" style={{ marginBottom: "1.25rem" }} data-testid="match-history">
      <div className="sg-section-header">
        <h2 className="sg-prof-card-title" style={{ margin: 0 }}>
          Historial de partidas
        </h2>
        {query.isSuccess && total > 0 && (
          <span className="sg-badge" data-testid="match-history-count" aria-live="polite">
            {offset + 1}–{offset + matches.length} de {total} partidas
          </span>
        )}
      </div>

      {loading ? (
        <Skeleton rows={PLAYER_MATCHES_PAGE_SIZE} height="4rem" />
      ) : query.isError && matches.length === 0 ? (
        <div className="empty-state">
          <p>No se pudieron cargar las partidas.</p>
          <button type="button" className="sg-btn sg-btn-secondary" onClick={() => void query.refetch()}>Reintentar</button>
        </div>
      ) : matches.length === 0 ? (
        <p className="empty-state">Este jugador aún no tiene partidas registradas en el torneo.</p>
      ) : (
        <>
          <div ref={listRef} className="match-list" aria-busy={query.isPlaceholderData} style={{ minHeight, opacity: query.isPlaceholderData ? 0.55 : 1 }}>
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
          <Pager page={page} totalPages={totalPages} onChange={goTo} label="Páginas del historial" testId="match-history-pages" />
        </>
      )}
    </section>
  )
}
