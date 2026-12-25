"use client"

import InfoTooltip from "@/components/InfoTooltip"
import { ROLE_LABEL } from "@/constants/roles"
import type { ScoreMetric } from "@/constants/soloScore"
import { scoreColor } from "@/lib/soloScore"
import type { MatchPerformance, MetricScore } from "@/types/Performance"
import { UNKNOWN, formatCount, formatPosition, formatScore } from "./format"

const METRIC_LABEL: Record<ScoreMetric, string> = { kda: "KDA", kp: "KP", farm: "CS / min", damage: "Daño / min", vision: "Visión / min" }

function formatMetric({ metric, value }: MetricScore): string {
  if (value === null) return UNKNOWN
  if (metric === "kp") return `${Math.round(value * 100)}%`
  if (metric === "damage") return formatCount(value)
  return value.toFixed(metric === "farm" ? 1 : 2)
}

const formatWeight = (v: number) => `${Number(v.toFixed(1))}%`

function statusText(p: MatchPerformance): string {
  if (p.status === "final") return "Nota definitiva"
  if (p.status === "provisional") return "Nota provisional: faltan métricas y se reajustaron los pesos"
  if (p.status === "remake") return "Remake: la partida no se evalúa"
  return p.role ? "Sin evaluación: faltan estadísticas de esta partida" : "Sin evaluación: Riot no informó el rol"
}

function positionText(p: MatchPerformance): string {
  if (p.position === null) return "Posición no disponible: requiere datos completos de los diez jugadores."
  const names = { MVP: "MVP, mayor nota de la partida", ACE: "ACE, mayor nota del equipo derrotado" }
  return [`${formatPosition(p.position)} de 10${p.tied ? " (empate)" : ""}`, ...p.distinctions.map((d) => names[d])].join(" · ")
}

/** Nota, posición y desglose del SoloGae Score. El clic no despliega la tarjeta: abre el detalle de la nota. */
export default function Score({ performance: p }: { performance: MatchPerformance }) {
  const evaluated = p.score !== null
  const main = p.distinctions[0]
  const label = evaluated
    ? `SoloGae Score ${formatScore(p.score)}${p.status === "provisional" ? " provisional" : ""}. Ver detalle`
    : `${p.status === "remake" ? "Remake" : "Sin evaluación"}. Ver motivo`

  return (
    <div className="mc-perf" data-testid="match-performance" onClick={(e) => e.stopPropagation()}>
      <InfoTooltip
        label={label}
        title={`SoloGae Score ${p.version}`}
        triggerClassName="mc-score-btn"
        trigger={evaluated ? (
          <>
            <span className="mc-perf-item">
              <span className={`mc-score mc-score--${scoreColor(p.score!)}`} data-testid="match-score">{formatScore(p.score)}</span>
              <span className="mc-sub">{p.status === "provisional" ? "Provisional" : "Nota"}</span>
            </span>
            <span className="mc-perf-item" data-testid="match-position">
              <span className="mc-main">{formatPosition(p.position)}</span>
              {main ? <span className={`mc-badge mc-badge--${main.toLowerCase()}`}>{main}</span> : <span className="mc-sub">{p.tied ? "Empate" : "Posición"}</span>}
            </span>
          </>
        ) : <span className="mc-no-score">{p.status === "remake" ? "Remake" : "Sin evaluación"}</span>}
      >
        <p>{statusText(p)}{p.role ? ` · Rol: ${ROLE_LABEL[p.role] ?? p.role}` : ""}</p>
        {evaluated && <p>{positionText(p)}</p>}
        {p.metrics.length > 0 && (
          <table className="mc-score-table">
            <thead><tr><th scope="col">Métrica</th><th scope="col">Valor</th><th scope="col">Puntos</th><th scope="col">Peso</th></tr></thead>
            <tbody>
              {p.metrics.map((m) => (
                <tr key={m.metric}>
                  <th scope="row">{METRIC_LABEL[m.metric]}</th>
                  <td>{formatMetric(m)}</td>
                  <td>{m.weight === 0 ? "No aplica" : formatScore(m.score)}</td>
                  <td>{evaluated && m.score !== null && m.appliedWeight !== m.weight ? `${formatWeight(m.appliedWeight)} (de ${m.weight}%)` : `${m.weight}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mc-score-note">Métrica propia y orientativa de SoloGae, no oficial de Riot. No influye en el ranking ni en los premios.</p>
      </InfoTooltip>
    </div>
  )
}
