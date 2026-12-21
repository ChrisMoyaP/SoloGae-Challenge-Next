"use client"

import FallbackImage from "@/components/FallbackImage"
import { formatEventShortDateTime } from "@/constants/events"
import type { MatchSummary } from "@/types/MatchSummary"
import { getChampionImageUrl } from "@/utils/dataDragon"
import { calcKda } from "@/utils/kda"
import ItemSlots from "./ItemSlots"

export const POSITION_ES: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungla",
  MIDDLE: "Mid",
  BOTTOM: "ADC",
  UTILITY: "Support",
}

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = String(seconds % 60).padStart(2, "0")
  return `${m}:${s}`
}

function formatRelative(ts: number): string {
  if (!ts) return "Reciente"
  const mins = Math.max(1, Math.floor((Date.now() - ts) / 60_000))
  if (mins < 60) return `Hace ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Hace ${hours} h`
  return `Hace ${Math.floor(hours / 24)} d`
}

interface Props {
  match: MatchSummary
  expanded: boolean
  onToggle: () => void
  runeIcon: string | null
}

/** Tarjeta de partida con detalle expandible (Resumen e Historial del perfil). */
export default function MatchCard({ match: m, expanded, onToggle, runeIcon }: Props) {
  const ratio = calcKda({ kills: m.kills, deaths: m.deaths, assists: m.assists })
  const kdaClass = ratio >= 3 ? "great" : ratio < 1 ? "poor" : "normal"
  const teams = [
    { id: 100, title: "Equipo Azul", cls: "blue" },
    { id: 200, title: "Equipo Rojo", cls: "red" },
  ]

  return (
    <div className={`match-card ${m.win ? "win" : "loss"}`} data-testid="match-card" data-match-id={m.matchId} onClick={onToggle}>
      <div className="match-card-row">
        <FallbackImage src={getChampionImageUrl(m.championName)} alt={m.championName} className="match-champ-icon" />
        <span className={m.win ? "sg-pill-win" : "sg-pill-loss"}>{m.win ? "Victoria" : "Derrota"}</span>
        <div className="match-kda">
          {m.kills} / {m.deaths} / {m.assists}
        </div>
        <div className="match-champ-name">Grieta del Invocador</div>
        <div className="match-duration">{formatRelative(m.gameStartTimestamp)} →</div>
      </div>

      {expanded && (
        <div className="match-expand" onClick={(e) => e.stopPropagation()}>
          <div className="match-expand-header">
            <div>
              <div className={`match-detail-kda ${kdaClass}`}>
                {m.kills} / {m.deaths} / {m.assists}
              </div>
              <div className="match-detail-ratio">
                ratio {ratio.toFixed(2)} · {formatDuration(m.duration)}
              </div>
            </div>
            {runeIcon && <FallbackImage src={runeIcon} alt="keystone" className="rune-icon" />}
            <div className="match-date">{formatEventShortDateTime(m.gameStartTimestamp)}</div>
          </div>

          <div className="match-detail-stats">
            {m.killParticipation !== null && (
              <div className="match-detail-stat">
                <span className="match-detail-stat-value">{Math.round(m.killParticipation * 100)}%</span>
                <span className="match-detail-stat-label">Part. kills</span>
              </div>
            )}
            {m.damagePerMinute !== null && (
              <div className="match-detail-stat">
                <span className="match-detail-stat-value">{Math.round(m.damagePerMinute).toLocaleString()}</span>
                <span className="match-detail-stat-label">Daño / min</span>
              </div>
            )}
            <div className="match-detail-stat">
              <span className="match-detail-stat-value">{m.totalMinionsKilled}</span>
              <span className="match-detail-stat-label">CS</span>
            </div>
            {m.teamPosition && (
              <div className="match-detail-stat">
                <span className="match-detail-stat-value">{POSITION_ES[m.teamPosition] ?? m.teamPosition}</span>
                <span className="match-detail-stat-label">Posición</span>
              </div>
            )}
          </div>

          <ItemSlots items={[m.item0, m.item1, m.item2, m.item3, m.item4, m.item5]} trinket={m.item6} />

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
