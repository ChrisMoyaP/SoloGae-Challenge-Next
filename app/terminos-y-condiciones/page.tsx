import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { ContactInfo, LegalSection } from "@/components/LegalPage"
import {
  LEGAL_ROUTES,
  RIOT_LEGAL_NOTICE_EN,
  RIOT_LEGAL_NOTICE_ES,
} from "@/constants/site"

export const metadata: Metadata = {
  title: "Términos y condiciones | SoloGae",
  description: "Términos y condiciones de uso de SoloGae.",
}

export default function TermsPage() {
  return (
    <LegalPage
      title="TÉRMINOS Y"
      accent="CONDICIONES"
      description="Condiciones de uso del sitio y de participación en las competiciones de SoloGae."
    >
      <LegalSection title="1. Descripción y finalidad">
        <p>
          SoloGae es una competición independiente de League of Legends. Este sitio publica el
          ranking, las estadísticas y las partidas de los participantes inscritos en cada
          edición, a partir de datos obtenidos mediante la API de Riot Games.
        </p>
        <p>
          El sitio es público y de solo lectura: no requiere crear una cuenta ni iniciar
          sesión para consultarlo.
        </p>
      </LegalSection>

      <LegalSection title="2. Aceptación y condiciones generales de uso">
        <p>Al utilizar este sitio aceptas estos términos. Te comprometes a:</p>
        <ul>
          <li>Utilizar el sitio solo para consultar la información publicada.</li>
          <li>
            No intentar acceder a áreas, endpoints o funciones administrativas no destinadas al
            público.
          </li>
          <li>
            No realizar consultas automatizadas masivas ni acciones que afecten la
            disponibilidad del servicio.
          </li>
          <li>No utilizar la información publicada para acosar o perjudicar a otras personas.</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Responsabilidades de los participantes">
        <p>Quienes se inscriben en una competición de SoloGae son responsables de:</p>
        <ul>
          <li>Entregar información correcta sobre su Riot ID y, si corresponde, su canal de Twitch.</li>
          <li>Cumplir el <Link href={LEGAL_ROUTES.rules}>reglamento</Link> de la edición en la que participan.</li>
          <li>Respetar los Términos de Servicio y las políticas de Riot Games.</li>
          <li>Mantener un comportamiento respetuoso con el resto de participantes y la comunidad.</li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Uso de información obtenida mediante la API de Riot Games">
        <p>
          SoloGae obtiene rangos, League Points, historial de partidas y estadísticas desde la
          API pública de Riot Games, únicamente para los participantes inscritos y para
          mostrar su desempeño en la competición. El detalle de los datos tratados se describe
          en la <Link href={LEGAL_ROUTES.privacy}>Política de privacidad</Link>.
        </p>
        <p>
          La información puede presentar retrasos o diferencias respecto del cliente del juego,
          ya que depende de la disponibilidad y de los límites de uso de la API de Riot Games.
        </p>
      </LegalSection>

      <LegalSection title="5. Conductas prohibidas">
        <ul>
          <li>El hostigamiento y el comportamiento tóxico.</li>
          <li>La suplantación de identidad de participantes, de la organización o de terceros.</li>
          <li>Interferir con el funcionamiento del sitio o intentar vulnerar su seguridad.</li>
          <li>Cualquier conducta prohibida por el reglamento de la competición.</li>
        </ul>
      </LegalSection>

      <LegalSection title="6. Trampas, manipulación de resultados y explotación de errores">
        <p>
          Está prohibido obtener ventaja mediante trampas, programas o medios no permitidos por
          Riot Games, manipular resultados o aprovechar errores del juego o de este sitio. Los
          errores detectados en el sitio deben informarse a la administración.
        </p>
        <p>
          La organización podrá aplicar las sanciones previstas en el reglamento a quienes
          incurran en estas conductas.
        </p>
      </LegalSection>

      <LegalSection title="7. Participación en las competiciones">
        <p>
          Las condiciones de participación de cada edición (fechas, inscripción, requisitos de
          las cuentas, sanciones y premios) se establecen en el{" "}
          <Link href={LEGAL_ROUTES.rules}>reglamento</Link> correspondiente. En caso de
          diferencia entre estos términos y el reglamento, este último prevalece en lo relativo
          a la competición.
        </p>
      </LegalSection>

      <LegalSection title="8. Propiedad intelectual">
        <p>
          League of Legends, Riot Games y todas sus propiedades asociadas son marcas comerciales o
          marcas registradas de Riot Games, Inc. Las imágenes de campeones, emblemas e íconos del
          juego pertenecen a Riot Games y se utilizan solo para identificar la información
          mostrada.
        </p>
        <p>
          El nombre SoloGae, su identidad visual y los contenidos propios del sitio pertenecen a
          sus respectivos titulares.
        </p>
      </LegalSection>

      <LegalSection title="9. Independencia respecto de Riot Games">
        <p>
          SoloGae es un proyecto independiente. No es una plataforma oficial de Riot Games ni
          cuenta con su patrocinio o respaldo.
        </p>
        <p lang="en">{RIOT_LEGAL_NOTICE_EN}</p>
        <p>{RIOT_LEGAL_NOTICE_ES}</p>
      </LegalSection>

      <LegalSection title="10. Disponibilidad del servicio">
        <p>
          El sitio se ofrece tal como está. Puede presentar interrupciones, retrasos en la
          actualización de los datos o cambios en sus secciones, entre otros motivos por
          mantenimiento o por la disponibilidad de servicios externos como la API de Riot Games o
          Twitch.
        </p>
      </LegalSection>

      <LegalSection title="11. Modificación de los términos">
        <p>
          La administración puede actualizar estos términos. La versión vigente es la publicada
          en esta página, con su fecha de última actualización.
        </p>
      </LegalSection>

      <LegalSection id="contacto" title="12. Contacto con la administración">
        <ContactInfo />
      </LegalSection>
    </LegalPage>
  )
}
