import InfoTooltip from "@/components/InfoTooltip"
import { formatEventShortDateTime } from "@/constants/events"

/** RF-01 — Variación de LP en 24 h; el tooltip indica desde qué lectura real se mide. */
export default function TrendCell({ delta, since }: { delta: number | null; since?: string | null }) {
  const text = delta === null ? "—" : delta > 0 ? `↑ +${delta} LP` : delta < 0 ? `↓ ${delta} LP` : "0 LP"
  const tone = delta === null || delta === 0 ? "trend-neutral" : delta > 0 ? "trend-up" : "trend-down"
  return (
    // La fila completa abre el detalle: el clic en la tendencia solo muestra su explicación.
    <span onClick={(e) => e.stopPropagation()}>
      <InfoTooltip
        label={delta === null ? "Tendencia: datos insuficientes" : `Tendencia: ${delta} LP en las últimas 24 horas`}
        title="Tendencia · últimas 24 horas"
        trigger={<span className={tone}>{text}</span>}
        triggerClassName="trend-btn"
      >
        {delta === null ? (
          <p>Aún no hay dos lecturas de rango guardadas dentro del período para calcular la variación.</p>
        ) : (
          <p>
            Variación acumulada de LP, incluidos ascensos y descensos de división y liga
            {since ? <>, desde la lectura del {formatEventShortDateTime(new Date(since))} (hora de Chile)</> : null}.
          </p>
        )}
      </InfoTooltip>
    </span>
  )
}
