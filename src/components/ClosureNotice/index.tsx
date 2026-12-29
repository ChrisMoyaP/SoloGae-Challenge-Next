"use client"

import { formatEventLongDateTime, getEventConfig } from "@/constants/events"
import { useChallengesQuery } from "@/hooks/useSharedQueries"
import "./styles.css"

/**
 * RF-C6-14 — Estado del cierre del torneo (solo después del fin oficial):
 * sin captura → resultados provisionales; rango capturado → pendiente de aprobación;
 * aprobado → ranking y estadísticas congelados.
 */
export default function ClosureNotice({ className = "" }: { className?: string }) {
  const challenges = useChallengesQuery()
  const cfg = getEventConfig()
  if (Date.now() < cfg.end.getTime() || !challenges.data) return null
  const closure = challenges.data.closure ?? { status: "open" as const, approvedAt: null }
  let text: string
  let cls = "chl-info"
  switch (closure.status) {
    case "approved":
      cls = "chl-note"
      text = `Resultados definitivos aprobados por la organización${closure.approvedAt ? ` el ${formatEventLongDateTime(new Date(closure.approvedAt))}` : ""}. El ranking y las estadísticas están congelados: las partidas posteriores no los modifican.`
      break
    case "captured":
      text = "Rango definitivo capturado para todos los participantes. Los resultados quedan pendientes de la aprobación de la organización."
      break
    default:
      text = "El torneo terminó. Los resultados son provisionales hasta que la organización registre el rango definitivo de cada participante (después de su última partida iniciada antes del cierre)."
  }
  return (
    <p className={`${cls} ${className}`.trim()} role="status" data-testid="closure-notice" data-closure={closure.status}>
      {text}
    </p>
  )
}
