import type { Metadata } from "next"
import ContactForm from "@/components/ContactForm"

export const metadata: Metadata = {
  title: "Contacto | SoloGae",
  description: "Envía tu consulta a la organización de SoloGae.",
}

/** RF-104 — Formulario de contacto independiente. `?motivo=<id>` preselecciona el motivo. */
export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const motivo = typeof params.motivo === "string" ? params.motivo : undefined

  return (
    <main className="sg-container sg-ranking-page">
      <section className="sg-ranking-banner">
        <div>
          <span className="sg-hero-kicker">SOLOGAE</span>
          <h1 className="sg-hero-title" style={{ marginBottom: "0.4rem" }}>
            Contacto
          </h1>
          <p className="sg-hero-desc" style={{ marginBottom: 0 }}>
            ¿Tienes alguna duda sobre SoloGae? Envíanos tu consulta a través del siguiente formulario.
          </p>
        </div>
      </section>

      <ContactForm initialReason={motivo} />
    </main>
  )
}
