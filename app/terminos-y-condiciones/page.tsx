import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { LegalSection, type LegalTocItem } from "@/components/LegalPage"
import { LEGAL_ROUTES } from "@/constants/site"

export const metadata: Metadata = {
  title: "Términos y condiciones | SoloGae",
  description: "Condiciones de uso del sitio de SoloGae.",
}

// RF-105 / RF-127 (ciclo 5) — Términos breves, en seis secciones, solo sobre el uso del sitio. Las
// reglas competitivas (premios, desempates, montos, fechas, sanciones, requisitos) están en el
// reglamento y no se repiten aquí. La organización es una persona natural: no se publican datos
// de identidad que no fueron entregados (docs/PENDIENTES_LEGALES.md). El aviso legal de Riot se
// muestra una sola vez, en el footer (RF-102).

const TOC: readonly LegalTocItem[] = [
  { id: "sobre", title: "1. Sobre SoloGae" },
  { id: "uso", title: "2. Uso del sitio" },
  { id: "informacion", title: "3. Información y estadísticas" },
  { id: "servicios-externos", title: "4. Servicios externos" },
  { id: "propiedad", title: "5. Propiedad intelectual" },
  { id: "participacion", title: "6. Participación y contacto" },
]

export default function TermsPage() {
  return (
    <LegalPage
      title="TÉRMINOS Y"
      accent="CONDICIONES"
      description="Condiciones de uso del sitio de SoloGae."
      toc={TOC}
    >
      <LegalSection id="sobre" title="1. Sobre SoloGae">
        <p>
          SoloGae es una competición amistosa e independiente de League of Legends, organizada por una persona natural.
          Este sitio publica el ranking, las estadísticas y los desafíos de los participantes inscritos.
        </p>
        <p>SoloGae no es un evento oficial de Riot Games ni cuenta con su patrocinio o respaldo.</p>
      </LegalSection>

      <LegalSection id="uso" title="2. Uso del sitio">
        <p>
          El sitio es gratuito y se puede consultar sin crear una cuenta ni iniciar sesión. Al usarlo, aceptas estos
          términos. Si no estás de acuerdo, no lo utilices. No está permitido:
        </p>
        <ul>
          <li>Intentar acceder sin autorización a funciones o áreas administrativas.</li>
          <li>Manipular o falsear la información del sitio.</li>
          <li>Interferir con su funcionamiento, por ejemplo con consultas automatizadas masivas.</li>
          <li>Enviar spam.</li>
          <li>Abusar del formulario de contacto (envíos masivos, repetidos o con contenido ofensivo).</li>
          <li>Usar la información publicada para acosar o perjudicar a otras personas.</li>
        </ul>
        <p>
          Ante un uso indebido, la organización puede limitar temporalmente el acceso al sitio o a sus formularios. El
          sitio puede interrumpirse por mantenimiento, y estos términos pueden actualizarse: la versión vigente es la
          publicada en esta página, con su fecha de última actualización.
        </p>
      </LegalSection>

      <LegalSection id="informacion" title="3. Información y estadísticas">
        <p>
          Las estadísticas se actualizan de forma periódica y pueden tener retrasos o errores temporales. Lo publicado
          tiene carácter informativo; si un dato no coincide con una partida, la organización lo revisa y corrige.
        </p>
        <p>
          El uso de tus datos personales, por ejemplo al enviar una consulta, se explica en la{" "}
          <Link href={LEGAL_ROUTES.privacy}>política de privacidad</Link>.
        </p>
      </LegalSection>

      <LegalSection id="servicios-externos" title="4. Servicios externos">
        <p>
          El sitio depende de servicios de terceros, como la API de Riot Games y Twitch. Sus interrupciones o cambios
          pueden afectar la información mostrada y no dependen de SoloGae. Si detectas una inconsistencia, puedes
          reportarla mediante el{" "}
          <Link href={`${LEGAL_ROUTES.contact}?motivo=tecnico`}>formulario de contacto</Link>.
        </p>
      </LegalSection>

      <LegalSection id="propiedad" title="5. Propiedad intelectual">
        <p>
          El nombre SoloGae, su identidad visual y los contenidos propios del sitio pertenecen a su organización.
          League of Legends, Riot Games y sus recursos (imágenes de campeones, emblemas e íconos) pertenecen a Riot Games,
          Inc. y se usan solo para identificar la información mostrada. Twitch y los contenidos de cada transmisión
          pertenecen a sus respectivos titulares. El aviso legal de Riot Games se encuentra al pie de cada página.
        </p>
      </LegalSection>

      <LegalSection id="participacion" title="6. Participación y contacto">
        <p>
          Las condiciones para participar (inscripción, requisitos, premios y sanciones) están en el{" "}
          <Link href={LEGAL_ROUTES.rules}>reglamento del torneo</Link>. En lo relativo a la competición, el reglamento
          prevalece sobre estos términos.
        </p>
        <p>
          Para consultas sobre estos términos, utiliza el{" "}
          <Link href={LEGAL_ROUTES.contact}>formulario de contacto</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
