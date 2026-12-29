import { RIOT_LEGAL_NOTICE_EN, RIOT_LEGAL_NOTICE_ES } from "@/constants/site"
import "./styles.css"

/**
 * RF-102 — Aviso legal de Riot Games, en un único lugar (footer).
 *
 * - Traducción al español como texto principal (el sitio está en español).
 * - Texto oficial en inglés siempre visible (Riot exige que sea "readily visible"), en formato
 *   compacto y marcado con lang="en". No se pliega ni se oculta: la política de Riot no confirma
 *   que un desplegable cumpla ese requisito (ver docs/PENDIENTES_LEGALES.md).
 * - La traducción no se presenta como sustituto del original.
 */
export default function RiotLegalNotice() {
  return (
    <div className="sg-riot-notice" data-testid="riot-legal-notice">
      <p className="sg-riot-notice-es">{RIOT_LEGAL_NOTICE_ES}</p>
      <p className="sg-riot-notice-en">
        <span className="sg-riot-notice-label">Texto oficial:</span>{" "}
        <span lang="en">{RIOT_LEGAL_NOTICE_EN}</span>
      </p>
    </div>
  )
}
