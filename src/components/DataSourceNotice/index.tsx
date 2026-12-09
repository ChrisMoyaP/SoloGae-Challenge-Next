import { REAL_STREAM_TEXT, SIMULATED_STATS_TEXT } from "@/constants/dataSource"
import "./styles.css"

/**
 * RF-113 — Indicación discreta del origen de los datos. Componente genérico: no contiene lógica
 * de la DEMO ni datos de ningún participante. Solo se muestra si `show` es true.
 */
export function SimulatedStatsNotice({ show, className = "" }: { show: boolean; className?: string }) {
  if (!show) return null
  return (
    <p className={`sg-data-notice sg-data-notice-sim ${className}`.trim()} data-testid="simulated-stats-notice">
      <span aria-hidden="true">◆</span> {SIMULATED_STATS_TEXT}
    </p>
  )
}

export function RealStreamNotice({ show, className = "" }: { show: boolean; className?: string }) {
  if (!show) return null
  return (
    <p className={`sg-data-notice sg-data-notice-real ${className}`.trim()} data-testid="real-stream-notice">
      <span aria-hidden="true">●</span> {REAL_STREAM_TEXT}
    </p>
  )
}
