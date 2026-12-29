import Link from "next/link"
import BrandMedallion from "@/components/BrandMedallion"
import RiotLegalNotice from "@/components/RiotLegalNotice"
import { EDITION_ROMAN } from "@/constants/edition"
import { LEGAL_ROUTES, SITE_DESCRIPTION, SITE_NAME } from "@/constants/site"
import CurrentYear from "./CurrentYear"
import "./styles.css"

export default function Footer() {
  return (
    <footer className="sg-footer">
      <div className="sg-container">
        <div className="sg-footer-grid">
          <div className="sg-footer-brand">
            <Link href="/" className="sg-footer-logo" aria-label={`${SITE_NAME}, ir al inicio`}>
              <BrandMedallion height={48} />
              <span className="sg-footer-logo-text">SOLOGAE {EDITION_ROMAN}</span>
            </Link>
            <p className="sg-footer-desc">{SITE_DESCRIPTION}</p>
          </div>

          <nav className="sg-footer-col" aria-label="Información">
            <h2 className="sg-footer-heading">Información</h2>
            <ul>
              <li>
                <Link href={LEGAL_ROUTES.rules}>Reglamento del torneo</Link>
              </li>
              <li>
                <Link href={LEGAL_ROUTES.contact}>Contacto</Link>
              </li>
            </ul>
          </nav>

          <nav className="sg-footer-col" aria-label="Legal">
            <h2 className="sg-footer-heading">Legal</h2>
            <ul>
              <li>
                <Link href={LEGAL_ROUTES.terms}>Términos y condiciones</Link>
              </li>
              <li>
                <Link href={LEGAL_ROUTES.privacy}>Política de privacidad</Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="sg-footer-bottom">
          <RiotLegalNotice />
          <p className="sg-footer-copy">
            © <CurrentYear /> {SITE_NAME}. Todos los derechos reservados.
          </p>
        </div>
      </div>
    </footer>
  )
}
