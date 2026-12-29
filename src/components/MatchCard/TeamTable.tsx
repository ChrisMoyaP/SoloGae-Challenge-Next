import FallbackImage from "@/components/FallbackImage"
import { scoreColor } from "@/lib/soloScore"
import type { MatchTeamMember } from "@/types/MatchSummary"
import { getChampionImageUrl } from "@/utils/dataDragon"
import { calcKda, formatKda } from "@/utils/kda"
import { UNKNOWN, formatCount, formatPosition, formatScore } from "./format"

const STATUS_HINT: Record<MatchTeamMember["status"], string | undefined> = {
  final: undefined,
  provisional: "Nota provisional: faltan métricas",
  insufficient: "Sin evaluación: faltan estadísticas",
  remake: "Remake: la partida no se evalúa",
}

function PlayerRow({ player: p }: { player: MatchTeamMember }) {
  const name = p.name || p.championName
  const { kills, deaths, assists } = p
  const hasKda = kills !== null && deaths !== null && assists !== null
  return (
    <div role="row" className={`tt-row${p.isOwn ? " is-me" : ""}`} data-testid="team-player">
      <div role="rowheader" className="tt-player">
        <FallbackImage src={getChampionImageUrl(p.championName)} alt={p.championName} className="tt-icon" />
        <span className="tt-id">
          <span className="tt-name" title={`${name} · ${p.championName}`}>{name}</span>
          {p.distinctions.length > 0 && (
            <span className="tt-badges">
              {p.distinctions.map((d) => <span key={d} className={`mc-badge mc-badge--${d.toLowerCase()}`}>{d}</span>)}
            </span>
          )}
        </span>
      </div>
      <div role="cell">
        <span className="tt-main">{hasKda ? `${kills}/${deaths}/${assists}` : UNKNOWN}</span>
        {hasKda && <span className="tt-sub">{formatKda(calcKda({ kills, deaths, assists }))}</span>}
      </div>
      <div role="cell"><span className="tt-main">{formatCount(p.cs)}</span></div>
      <div role="cell" title={STATUS_HINT[p.status]}>
        {p.score === null ? UNKNOWN : <span className={`mc-score mc-score--${scoreColor(p.score)}`}>{formatScore(p.score)}</span>}
        {p.status === "provisional" && <span className="tt-sub">Prov.</span>}
      </div>
      <div role="cell">
        <span className="tt-main">{formatPosition(p.position)}</span>
        {p.tied && <span className="tt-sub">Empate</span>}
      </div>
    </div>
  )
}

/**
 * Comparativa compacta de un equipo. Notas y posiciones llegan calculadas del servidor: aquí no se evalúa nada.
 * Usa roles ARIA en vez de <table>: en Ranking queda dentro de otra tabla y heredaría sus estilos de celda.
 */
export default function TeamTable({ title, side, players }: { title: string; side: "blue" | "red"; players: MatchTeamMember[] }) {
  return (
    <div className={`team-block team-block--${side}`}>
      <div className="team-title">{title}</div>
      <div role="table" aria-label={title} className="team-table" data-testid={`team-table-${side}`}>
        <div role="row" className="tt-row tt-head">
          <div role="columnheader">Jugador</div>
          <div role="columnheader" title="Asesinatos / Muertes / Asistencias y ratio KDA">KDA</div>
          <div role="columnheader" title="Súbditos + monstruos de jungla">CS</div>
          <div role="columnheader" title="SoloGae Score">Nota</div>
          <div role="columnheader" title="Posición entre los diez jugadores">Pos.</div>
        </div>
        {players.map((p, i) => <PlayerRow key={`${p.championName}-${i}`} player={p} />)}
      </div>
    </div>
  )
}
