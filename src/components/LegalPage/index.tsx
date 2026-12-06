import type { ReactNode } from "react"
import { CONTACT, LEGAL_LAST_UPDATED } from "@/constants/site"
import "./styles.css"

interface LegalPageProps {
  /** Título con su palabra destacada (se mantiene el estilo de los banners). */
  title: string
  accent: string
  description: string
  children: ReactNode
}

/** Estructura común de las páginas institucionales (reglamento, términos, privacidad). */
export default function LegalPage({
  title,
  accent,
  description,
  children,
}: LegalPageProps) {
  return (
    <main className="sg-container sg-ranking-page">
      <section className="sg-ranking-banner">
        <div>
          <span className="sg-hero-kicker">SOLOGAE</span>
          <h1 className="sg-hero-title" style={{ marginBottom: "0.4rem" }}>
            {title} <span className="accent">{accent}</span>
          </h1>
          <p className="sg-hero-desc" style={{ marginBottom: 0 }}>
            {description}
          </p>
        </div>
      </section>

      <article className="sg-card sg-legal">
        <p className="sg-legal-updated">Última actualización: {LEGAL_LAST_UPDATED}</p>
        {children}
      </article>
    </main>
  )
}

interface LegalSectionProps {
  id?: string
  title: string
  children: ReactNode
}

export function LegalSection({ id, title, children }: LegalSectionProps) {
  return (
    <section id={id} className="sg-legal-section">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

/** Canal de contacto con la administración, o aviso si todavía no está configurado. */
export function ContactInfo() {
  if (!CONTACT) {
    return (
      <p className="sg-legal-pending">
        El canal de contacto oficial de la administración se publicará en esta sección.
      </p>
    )
  }

  return (
    <p>
      Puedes comunicarte con la administración de SoloGae a través de:{" "}
      <a
        href={CONTACT.href}
        {...(CONTACT.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {CONTACT.label}
      </a>
      .
    </p>
  )
}
