import type { HistoryMatch } from "@/lib/history/performanceSeries"
import { Skeleton, useLoading } from "@/components/Skeleton"
import { Bar, tone } from "./ChampionsRoles"
import { buildPlayPatterns, MIN_RELIABLE_GAMES, type PatternRow } from "./patterns"

function Row({ label, games, winrate }: PatternRow) {
  const few = games < MIN_RELIABLE_GAMES
  return (
    <li className={few ? "is-few" : tone(winrate ?? 0)}>
      <div className="sg-role-head"><span>{label}</span><strong>{winrate === null ? "—" : `${winrate}%`}</strong></div>
      <Bar pct={winrate ?? 0} />
      <div className="sg-role-sub">
        {games === 0 ? "Sin partidas" : `${games} ${games === 1 ? "partida" : "partidas"}${few ? " · pocas partidas" : ""}`}
      </div>
    </li>
  )
}

/** Win rate según cuándo y en qué condiciones juega. Se muestra solo si hay partidas. */
export default function PlayPatterns({ matches }: { matches: readonly HistoryMatch[] }) {
  const loading = useLoading()
  const patterns = buildPlayPatterns(matches)
  if (loading) return <Skeleton rows={4} height="4.5rem" />
  if (!patterns) return <p className="empty-state">Aún no hay partidas registradas en el torneo.</p>
  const minutes = Math.floor(patterns.secondsPlayed / 60)

  return (
    <div data-testid="play-patterns">
      <dl className="sg-pattern-totals">
        <div><dt>Tiempo total jugado</dt><dd>{Math.floor(minutes / 60)} h {minutes % 60} min</dd></div>
        <div><dt>Partidas por sesión</dt><dd>{patterns.gamesPerSession.toFixed(1)}</dd></div>
      </dl>
      <div className="sg-pattern-grid">
        {patterns.groups.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h3>{g.title}</h3>
            <ul>{g.rows.map((r) => <Row key={r.label} {...r} />)}</ul>
          </section>
        ))}
      </div>
      <p className="sg-champ-note">Porcentaje de victorias, en hora de Chile. Una sesión son partidas con menos de 1 hora de pausa entre ellas.</p>
    </div>
  )
}
