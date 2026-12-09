import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { LegalPending, LegalSection, type LegalTocItem } from "@/components/LegalPage"
import { LEGAL_ROUTES } from "@/constants/site"

export const metadata: Metadata = {
  title: "Términos y condiciones | SoloGae",
  description: "Condiciones de uso del sitio de SoloGae.",
}

// RF-105 — Solo el uso de la plataforma. Las reglas competitivas (premios, desempates, montos, fechas,
// sanciones, requisitos) están en el reglamento y no se repiten aquí. El aviso legal de Riot se
// muestra una sola vez, en el footer (RF-102). Texto sujeto a revisión jurídica (docs/PENDIENTES_LEGALES.md).

const TOC: readonly LegalTocItem[] = [
  { id: "alcance", title: "1. Identificación y alcance" },
  { id: "condiciones", title: "2. Condiciones de uso" },
  { id: "uso-permitido", title: "3. Uso permitido" },
  { id: "servicios-externos", title: "4. Información y servicios externos" },
  { id: "propiedad", title: "5. Propiedad intelectual" },
  { id: "torneos", title: "6. Participación en torneos" },
  { id: "disponibilidad", title: "7. Disponibilidad y modificaciones" },
  { id: "contacto", title: "8. Contacto" },
]

export default function TermsPage() {
  return (
    <LegalPage
      title="TÉRMINOS Y"
      accent="CONDICIONES"
      description="Condiciones de uso del sitio de SoloGae."
      toc={TOC}
    >
      <LegalSection id="alcance" title="1. Identificación y alcance">
        <p>
          SoloGae es una competición comunitaria e independiente de League of Legends. Este sitio publica el ranking,
          las estadísticas y los desafíos de los participantes inscritos.
        </p>
        <p>
          SoloGae no es un evento oficial de Riot Games. Estos términos regulan el uso del sitio; la competición se rige
          por su <Link href={LEGAL_ROUTES.rules}>reglamento</Link>.
        </p>
        <LegalPending>
          Los datos de identificación de la organización responsable se publicarán en esta sección.
        </LegalPending>
      </LegalSection>

      <LegalSection id="condiciones" title="2. Condiciones de uso">
        <ul>
          <li>El sitio es gratuito y se puede consultar sin crear una cuenta ni iniciar sesión.</li>
          <li>Al usarlo, aceptas estos términos. Si no estás de acuerdo, no lo utilices.</li>
          <li>
            El uso de tus datos personales, por ejemplo al enviar una consulta, se explica en la{" "}
            <Link href={LEGAL_ROUTES.privacy}>política de privacidad</Link>.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="uso-permitido" title="3. Uso permitido">
        <p>Puedes usar el sitio para consultar la información publicada. No está permitido:</p>
        <ul>
          <li>Intentar acceder sin autorización a funciones o áreas administrativas.</li>
          <li>Manipular o falsear la información del sitio.</li>
          <li>Interferir con su funcionamiento, por ejemplo con consultas automatizadas masivas.</li>
          <li>Enviar spam.</li>
          <li>Abusar del formulario de contacto (envíos masivos, repetidos o con contenido ofensivo).</li>
          <li>Usar la información publicada para acosar o perjudicar a otras personas.</li>
        </ul>
        <p>
          Ante un uso indebido, la organización puede limitar temporalmente el acceso al sitio o a sus formularios.
        </p>
      </LegalSection>

      <LegalSection id="servicios-externos" title="4. Información y servicios externos">
        <p>
          Las estadísticas dependen de la API de Riot Games y de otros servicios externos, como Twitch. Por eso pueden
          tener retrasos, errores temporales o interrupciones que no dependen de SoloGae.
        </p>
        <p>
          Si detectas una inconsistencia, puedes reportarla mediante el{" "}
          <Link href={`${LEGAL_ROUTES.contact}?motivo=tecnico`}>formulario de contacto</Link>.
        </p>
      </LegalSection>

      <LegalSection id="propiedad" title="5. Propiedad intelectual">
        <p>
          El nombre SoloGae, su identidad visual y los contenidos propios del sitio pertenecen a la organización de
          SoloGae.
        </p>
        <p>
          League of Legends, Riot Games y sus recursos (imágenes de campeones, emblemas e íconos) pertenecen a Riot Games,
          Inc. y se usan solo para identificar la información mostrada. Twitch y los contenidos de cada transmisión
          pertenecen a sus respectivos titulares. El aviso legal de Riot Games se encuentra al pie de cada página.
        </p>
      </LegalSection>

      <LegalSection id="torneos" title="6. Participación en torneos">
        <p>
          Las condiciones para participar (inscripción, requisitos, premios y sanciones) están en el{" "}
          <Link href={LEGAL_ROUTES.rules}>reglamento del torneo</Link>. En lo relativo a la competición, el reglamento
          prevalece sobre estos términos.
        </p>
      </LegalSection>

      <LegalSection id="disponibilidad" title="7. Disponibilidad y modificaciones">
        <p>
          El sitio puede interrumpirse por mantenimiento o por fallas de servicios externos. La organización procura
          restablecerlo lo antes posible.
        </p>
        <p>
          Estos términos pueden actualizarse. Los cambios relevantes se informarán en el sitio y la versión vigente es
          la publicada en esta página, con su fecha de última actualización.
        </p>
      </LegalSection>

      <LegalSection id="contacto" title="8. Contacto">
        <p>
          Para consultas sobre estos términos, utiliza el{" "}
          <Link href={LEGAL_ROUTES.contact}>formulario de contacto</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
