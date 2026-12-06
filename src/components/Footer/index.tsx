import Link from "next/link"
import BrandShield from "@/components/BrandShield"
import {
  CONTACT,
  LEGAL_ROUTES,
  RIOT_LEGAL_NOTICE_EN,
  RIOT_LEGAL_NOTICE_ES,
  SITE_DESCRIPTION,
  SITE_NAME,
} from "@/constants/site"
import CurrentYear from "./CurrentYear"
import "./styles.css"

export default function Footer() {
  return (
    <footer className="sg-footer">
      <div className="sg-container">
        <div className="sg-footer-grid">
          <div className="sg-footer-brand">
            <Link href="/" className="sg-footer-logo" aria-label={`${SITE_NAME}, ir al inicio`}>
              <BrandShield size={22} />
              <span className="sg-footer-logo-text">SOLOGAE</span>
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
                {CONTACT ? (
                  <a
                    href={CONTACT.href}
                    {...(CONTACT.external
                      ? { target: "_blank", rel: "noopener noreferrer" }
                      : {})}
                  >
                    Contacto
                  </a>
                ) : (
                  <Link href={LEGAL_ROUTES.contact}>Contacto</Link>
                )}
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
          <p className="sg-footer-legal" lang="en">
            {RIOT_LEGAL_NOTICE_EN}
          </p>
          <p className="sg-footer-legal">{RIOT_LEGAL_NOTICE_ES}</p>
          <p className="sg-footer-copy">
            © <CurrentYear /> {SITE_NAME}. Todos los derechos reservados.
          </p>
        </div>
      </div>
    </footer>
  )
}
