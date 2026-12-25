"use client"

import FallbackImage from "@/components/FallbackImage"
import { formatEventShortDateTime } from "@/constants/events"
import { ROLE_LABEL } from "@/constants/roles"
import type { MatchSummary } from "@/types/MatchSummary"
import { getChampionImageUrl } from "@/utils/dataDragon"
import { calcKda, formatKda } from "@/utils/kda"
import ItemSlots from "./ItemSlots"
import Score from "./Score"
import { UNKNOWN, barPercent, csTotal, formatCount, formatDamage, formatDuration, perMinute } from "./format"
import "./styles.css"

interface Props {
  match: MatchSummary
  expanded: boolean
  onToggle: () => void
  runeIcon: string | null
}

const NOT_RECORDED = "Dato no registrado en esta partida"

function DamageBar({ kind, label, title, value, max, estimated }: {
  kind: "dealt" | "taken"; label: string; title: string; value: number | null; max: number | null; estimated?: boolean
}) {
  const pct = barPercent(value, max)
  const hint = value === null ? NOT_RECORDED : estimated ? "Aproximado: daño por minuto × duración" : pct !== null ? `${pct}% del máximo de la partida` : undefined
  return (
    <div className={`mc-dmg mc-dmg--${kind}`} data-testid={`match-damage-${kind}`} title={hint ? `${title}. ${hint}` : title}>
      <span className="mc-dmg-label">{label}</span>
      <span className="mc-dmg-value">{formatDamage(value, estimated)}</span>
      {pct !== null && (
        <span className="mc-bar" aria-hidden="true">
          <span className="mc-bar-fill" style={{ width: `${pct}%` }} />
        </span>
      )}
    </div>
  )
}

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="match-detail-stat" title={title ?? (value === UNKNOWN ? NOT_RECORDED : undefined)}>
      <span className="match-detail-stat-value">{value}</span>
      <span className="match-detail-stat-label">{label}</span>
    </div>
  )
}

/**
 * Tarjeta de partida única para Ranking, Historial y Resumen. La distribución depende del ancho del
 * contenedor (container queries en styles.css), no de la página. "—" significa dato desconocido, nunca 0.
 */
export default function MatchCard({ match: m, expanded, onToggle, runeIcon }: Props) {
  const ratio = calcKda(m)
  const kdaClass = ratio >= 3 ? "great" : ratio < 1 ? "poor" : "normal"
  const cs = csTotal(m)
  const role = ROLE_LABEL[m.teamPosition] ?? m.teamPosition
  const kp = m.killParticipation === null ? UNKNOWN : `${Math.round(m.killParticipation * 100)}%`
  const csPerMin = perMinute(cs, m.duration)
  const csHint = cs === null ? `Solo se conocen los súbditos (${formatCount(m.totalMinionsKilled)}): los monstruos de jungla no se registraron en esta partida` : `${formatCount(m.totalMinionsKilled)} súbditos + ${formatCount(m.neutralMinionsKilled)} monstruos de jungla`
  const teams = [
    { id: 100, title: "Equipo Azul", cls: "blue" },
    { id: 200, title: "Equipo Rojo", cls: "red" },
  ]

  return (
    <div className={`match-card ${m.win ? "win" : "loss"}`} data-testid="match-card" data-match-id={m.matchId} onClick={onToggle}>
      <div className="mc-row">
        <div className="mc-id">
          <span className="mc-champ">
            <FallbackImage src={getChampionImageUrl(m.championName)} alt={m.championName} className="mc-champ-icon" />
            {runeIcon && <FallbackImage src={runeIcon} alt="Runa principal" className="mc-rune" />}
          </span>
          <span className="mc-id-text">
            <span className="mc-champ-name">{m.championName}</span>
            <span className="mc-sub">
              <span className={m.win ? "sg-pill-win" : "sg-pill-loss"}>{m.win ? "Victoria" : "Derrota"}</span>
              {role && <span>{role}</span>}
            </span>
          </span>
        </div>

        <div className="mc-block mc-kda">
          <span className="mc-main">{m.kills} / {m.deaths} / {m.assists}</span>
          <span className="mc-sub"><span className={`mc-ratio ${kdaClass}`}>{formatKda(ratio)} KDA</span> · KP {kp}</span>
        </div>

        <div className="mc-block mc-cs" data-testid="match-cs" title={csHint}>
          <span className="mc-main">{formatCount(cs)} CS</span>
          <span className="mc-sub">{csPerMin} /min</span>
        </div>

        <div className="mc-damage">
          <DamageBar kind="dealt" label="A campeones" title="Daño a campeones" value={m.damageToChampions} max={m.maxDamageToChampions} estimated={m.damageToChampionsEstimated} />
          <DamageBar kind="taken" label="Recibido" title="Daño total recibido" value={m.damageTaken} max={m.maxDamageTaken} />
        </div>

        <div className="mc-block mc-wards" data-testid="match-wards" title={m.wardsPlaced === null ? `Centinelas. ${NOT_RECORDED}` : "Centinelas colocados y destruidos"}>
          <span className="mc-main">{formatCount(m.wardsPlaced)} / {formatCount(m.wardsKilled)}</span>
          <span className="mc-sub">Centinelas col. / dest.</span>
        </div>

        <div className="mc-items">
          <ItemSlots items={[m.item0, m.item1, m.item2, m.item3, m.item4, m.item5]} trinket={m.item6} />
        </div>

        <Score performance={m.performance} />

        <div className="mc-meta">
          <span className="mc-date">{formatEventShortDateTime(m.gameStartTimestamp)}</span>
          <span className="mc-sub">{formatDuration(m.duration)}</span>
        </div>

        {/* El clic burbujea a la tarjeta: el botón solo aporta foco y estado accesible. */}
        <button type="button" className="mc-toggle" aria-expanded={expanded} aria-label={expanded ? "Ocultar detalle de la partida" : "Ver detalle de la partida"}>
          <span aria-hidden="true">▾</span>
        </button>
      </div>

      {expanded && (
        <div className="match-expand" data-testid="match-detail" onClick={(e) => e.stopPropagation()}>
          <div className="match-detail-stats">
            <Stat label="Daño a campeones" value={formatDamage(m.damageToChampions, m.damageToChampionsEstimated)} title={m.damageToChampionsEstimated ? "Aproximado: daño por minuto × duración" : undefined} />
            <Stat label="Daño a campeones / min" value={m.damagePerMinute === null ? UNKNOWN : formatCount(Math.round(m.damagePerMinute))} />
            <Stat label="Daño a todas las unidades" value={formatDamage(m.damageTotal)} />
            <Stat label="Daño recibido" value={formatDamage(m.damageTaken)} />
            <Stat label="CS totales" value={formatCount(cs)} title={csHint} />
            <Stat label="CS / min" value={csPerMin} title={csHint} />
            <Stat label="Part. en asesinatos" value={kp} />
            <Stat label="Centinelas colocados" value={formatCount(m.wardsPlaced)} />
            <Stat label="Centinelas destruidos" value={formatCount(m.wardsKilled)} />
            <Stat label="Puntaje de visión" value={formatCount(m.visionScore)} />
          </div>

          <div className="teams-grid">
            {teams.map((t) => (
              <div key={t.id} className="team-block">
                <div className={`team-title ${t.cls}`}>{t.title}</div>
                {m.participants
                  .filter((p) => p.teamId === t.id)
                  .map((p, i) => (
                    <div key={`${p.championName}-${i}`} className={`team-player ${p.championName === m.championName ? "is-me" : ""}`}>
                      <FallbackImage src={getChampionImageUrl(p.championName)} alt={p.championName} className="team-champ-icon" />
                      {p.name || p.championName}
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
