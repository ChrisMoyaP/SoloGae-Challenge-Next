import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { ContactInfo, LegalSection } from "@/components/LegalPage"
import { LEGAL_ROUTES } from "@/constants/site"

export const metadata: Metadata = {
  title: "Reglamento | SoloGae",
  description: "Reglamento de SoloGae 2, competición independiente de League of Legends.",
}

// Solo información confirmada por la organización. Los puntos aún no definidos se
// indican como pendientes de publicación (ver help/procedures/riot-production-key.md).
export default function RulesPage() {
  return (
    <LegalPage
      title="REGLAMENTO"
      accent="SOLOGAE 2"
      description="Condiciones de participación de la segunda edición de SoloGae."
    >
      <LegalSection title="1. Descripción de la competición">
        <p>
          SoloGae 2 es una competición independiente de League of Legends organizada por la
          administración de SoloGae. Se disputa en la modalidad <strong>Ranked Solo/Duo</strong>.
        </p>
        <p>
          SoloGae no es un evento oficial de Riot Games y no cuenta con su patrocinio ni
          respaldo.
        </p>
      </LegalSection>

      <LegalSection title="2. Fechas">
        <ul>
          <li>
            <strong>Recolección de pagos:</strong> desde el 10 de enero de 2027.
          </li>
          <li>
            <strong>Inicio de la competición:</strong> 15 de enero de 2027.
          </li>
          <li>
            <strong>Finalización de la competición:</strong> 15 de febrero de 2027.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="3. Inscripción">
        <ul>
          <li>
            El valor de la inscripción es de <strong>$15.000 CLP</strong> por participante.
          </li>
          <li>La recolección de pagos comienza el 10 de enero de 2027.</li>
        </ul>
        <p className="sg-legal-pending">
          El procedimiento de inscripción, los medios de pago y la fecha de cierre de
          inscripciones se publicarán en esta sección.
        </p>
      </LegalSection>

      <LegalSection title="4. Cuentas y servidores">
        <ul>
          <li>Pueden participar jugadores de distintos servidores.</li>
          <li>No es obligatorio utilizar una cuenta nueva.</li>
          <li>
            La cuenta inscrita debe cumplir las restricciones de Elo establecidas por la
            organización.
          </li>
          <li>
            Cada participante debe respetar los Términos de Servicio de Riot Games con la
            cuenta inscrita.
          </li>
        </ul>
        <p className="sg-legal-pending">
          Las restricciones de Elo aplicables y los servidores admitidos se publicarán en
          esta sección.
        </p>
      </LegalSection>

      <LegalSection title="5. Ranking">
        <p>
          El ranking publicado en el sitio ordena a los participantes según su rango en Ranked
          Solo/Duo (división y League Points), con datos obtenidos de la API de Riot Games. Las
          estadísticas de partidas consideran únicamente las partidas de Ranked Solo/Duo jugadas
          dentro del periodo de la competición.
        </p>
      </LegalSection>

      <LegalSection title="6. Conducta">
        <p>
          Está prohibido el hostigamiento y el comportamiento tóxico hacia otros participantes,
          jugadores, la organización o la comunidad, tanto dentro como fuera del juego.
        </p>
        <p>
          Los incumplimientos se sancionan mediante un sistema progresivo de advertencias y
          suspensiones aplicado por la organización.
        </p>
        <p className="sg-legal-pending">
          El detalle de las etapas del sistema de advertencias y suspensiones se publicará en
          esta sección.
        </p>
      </LegalSection>

      <LegalSection title="7. Trampas y manipulación de resultados">
        <p>
          Está prohibido cualquier tipo de trampa, el uso de programas o medios no permitidos por
          Riot Games y la manipulación de resultados. La organización podrá aplicar las sanciones
          contempladas en este reglamento ante cualquier incumplimiento.
        </p>
      </LegalSection>

      <LegalSection title="8. Premios">
        <p>Los premios se distribuyen en distintas categorías.</p>
        <p className="sg-legal-pending">
          Las categorías, los montos y los criterios de asignación de cada premio se publicarán
          en esta sección antes del inicio de la competición.
        </p>
      </LegalSection>

      <LegalSection title="9. Otras condiciones">
        <p>
          El uso del sitio se rige además por los{" "}
          <Link href={LEGAL_ROUTES.terms}>Términos y condiciones</Link> y la{" "}
          <Link href={LEGAL_ROUTES.privacy}>Política de privacidad</Link>.
        </p>
      </LegalSection>

      <LegalSection title="10. Contacto">
        <ContactInfo />
      </LegalSection>
    </LegalPage>
  )
}
