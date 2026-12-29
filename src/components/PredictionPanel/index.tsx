"use client"

import Link from "next/link"
import type { PredictionEntry } from "@/types/Prediction"
import { buildPlayerUrl } from "@/utils/playerUrl"
import { Skeleton, useLoading } from "@/components/Skeleton"
import InfoTooltip from "@/components/InfoTooltip"
import { getEventConfig } from "@/constants/events"
import { predictionWeights, tournamentProgress, type PredictionWeights } from "@/lib/prediction"

interface Props {
  entries: PredictionEntry[]
  loading?: boolean
}

const FACTORS: { key: keyof PredictionWeights; label: string; help: string }[] = [
  { key: "rank", label: "Rango y LP actuales", help: "distancia al líder" },
  { key: "evolution", label: "Evolución de LP", help: "últimos 7 días" },
  { key: "activity", label: "Actividad reciente", help: "baja al dejar de jugar y se recupera al volver" },
  { key: "winrate", label: "Winrate", help: "ajustado por cantidad de partidas" },
  { key: "consistency", label: "Regularidad", help: "días con partidas" },
]

/** Se monta al abrir el tooltip: los pesos dependen de la hora actual (solo cliente). */
function PredictionHelp() {
  const weights = predictionWeights(tournamentProgress(Date.now(), getEventConfig()))
  return (
    <>
      <p style={{ margin: 0 }}>Estimación orientativa, no una probabilidad validada estadísticamente. No afecta el ranking, los premios ni las reglas.</p>
      <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
        {FACTORS.map((f) => (
          <li key={f.key}>
            <strong>{f.label}</strong> ({Math.round(weights[f.key] * 100)} %): {f.help}.
          </li>
        ))}
      </ul>
      <p style={{ margin: 0 }}>Los pesos cambian con el torneo: al comienzo importa más el crecimiento y, cerca del cierre, el rango.</p>
    </>
  )
}

const POSITION_COLOR = ["var(--gold)", "var(--rank-2)", "var(--rank-3)"]

export default function PredictionPanel({ entries, loading }: Props) {
  const showSkeleton = useLoading(loading)
  const ranked = entries.filter((e): e is PredictionEntry & { pct: number } => e.pct !== null)
  const noData = entries.filter((e) => e.pct === null)

  if (showSkeleton) return <div className="sg-card sg-prediction" id="prediccion"><Skeleton rows={8} height="2.6rem" /></div>

  if (!entries.length) {
    return (
      <div className="sg-card sg-prediction" id="prediccion">
        <p style={{ color: "var(--text-muted)", textAlign: "center", fontSize: 14 }}>
          No hay datos para calcular la predicción.
        </p>
      </div>
    )
  }

  return (
    <div className="sg-card sg-prediction" id="prediccion">
      <div className="sg-section-header">
        <div className="sg-section-title-group">
          <h2 className="sg-section-title" style={{ fontSize: "1rem" }}>
            Predicción de ganador
          </h2>
          <InfoTooltip label="Cómo se calcula la predicción" title="Cómo se calcula">
            <PredictionHelp />
          </InfoTooltip>
        </div>
        <span className="sg-badge sg-badge-tournament">Estimación orientativa</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {ranked.map((entry, idx) => {
          const isFirst = idx === 0
          const barColor = isFirst
            ? "linear-gradient(90deg, var(--bronze), var(--gold))"
            : "linear-gradient(90deg, var(--turquoise-deep), var(--turquoise))"
          const posColor = POSITION_COLOR[idx] ?? "var(--text-muted)"

          return (
            <Link
              key={entry.alias}
              href={buildPlayerUrl(entry.gameName, entry.tagLine)}
              style={{
                display: "grid",
                gridTemplateColumns: "32px 120px 1fr 58px",
                alignItems: "center",
                gap: "0.75rem",
                padding: "0.6rem 0.75rem",
                background: isFirst
                  ? "color-mix(in srgb, var(--accent) 8%, transparent)"
                  : "var(--bg3)",
                border: isFirst
                  ? "1px solid color-mix(in srgb, var(--accent) 35%, transparent)"
                  : "1px solid var(--border)",
                borderRadius: "var(--radius)",
                textDecoration: "none",
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  fontSize: "0.95rem",
                  color: posColor,
                  textAlign: "center",
                }}
              >
                {isFirst ? "🏆" : idx + 1}
              </div>

              <div
                style={{
                  fontWeight: 600,
                  fontSize: "0.88rem",
                  color: isFirst ? "var(--accent)" : "var(--text)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {entry.alias}
              </div>

              <div
                style={{
                  background: "color-mix(in srgb, var(--text) 6%, transparent)",
                  borderRadius: 2,
                  height: 8,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${entry.pct}%`,
                    background: barColor,
                    borderRadius: 99,
                  }}
                />
              </div>

              <div
                style={{
                  textAlign: "right",
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: "0.98rem",
                  color: isFirst ? "var(--accent)" : "var(--text)",
                }}
              >
                {entry.pct < 0.1 ? "<0.1" : entry.pct.toFixed(1)}%
              </div>
            </Link>
          )
        })}
      </div>

      {noData.length > 0 && (
        <p style={{ margin: "0.85rem 0 0", fontSize: "0.8rem", color: "var(--text-muted)" }} data-testid="prediction-no-data">
          <strong>Sin datos suficientes:</strong> {noData.map((e) => e.alias).join(", ")}. Aún no tienen rango en SoloQ registrado.
        </p>
      )}
    </div>
  )
}
