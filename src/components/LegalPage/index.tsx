import type { ReactNode } from "react"
import { LEGAL_LAST_UPDATED } from "@/constants/site"
import "./styles.css"

export interface LegalTocItem {
  id: string
  title: string
}

interface LegalPageProps {
  /** Título con su palabra destacada (se mantiene el estilo de los banners). */
  title: string
  accent: string
  description: string
  /** RF-107: índice de navegación para las páginas extensas. */
  toc?: readonly LegalTocItem[]
  /** Fecha de última actualización; por defecto la común de los textos legales. */
  updated?: string | null
  children: ReactNode
}

/** Estructura común de las páginas informativas (reglamento, términos, privacidad, contacto). */
export default function LegalPage({
  title,
  accent,
  description,
  toc,
  updated = LEGAL_LAST_UPDATED,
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

      <article className="sg-card sg-parchment sg-legal">
        {updated && <p className="sg-legal-updated">Última actualización: {updated}</p>}
        {toc && toc.length > 0 && (
          <nav className="sg-legal-toc" aria-label="Contenido">
            <h2 className="sg-legal-toc-title">Contenido</h2>
            <ol>
              {toc.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`}>{item.title}</a>
                </li>
              ))}
            </ol>
          </nav>
        )}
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

/** Aviso destacado de un punto pendiente de confirmación por la organización. */
export function LegalPending({ children }: { children: ReactNode }) {
  return <p className="sg-legal-pending">{children}</p>
}
