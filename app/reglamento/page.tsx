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

      <LegalSection title="6. Conducta competitiva">
        <p>Están prohibidas las siguientes conductas, dentro y fuera del juego:</p>
        <ul>
          <li>Trolear intencionalmente.</li>
          <li>Perder partidas deliberadamente.</li>
          <li>Feeding intencional.</li>
          <li>Manipular resultados para obtener premios.</li>
          <li>Coordinar derrotas o victorias con otras personas.</li>
          <li>Abandonar partidas deliberadamente.</li>
          <li>Sabotear intencionalmente el rendimiento del equipo.</li>
          <li>Hostigar a otros participantes, jugadores, la organización o la comunidad.</li>
          <li>Mantener un comportamiento tóxico reiterado.</li>
        </ul>
        <p>
          Una mala partida, un KDA bajo, una derrota o los errores de juego <strong>no</strong> constituyen
          por sí mismos una infracción. La organización no aplica sanciones automáticas basadas solo en
          estadísticas: cada caso se revisa.
        </p>
      </LegalSection>

      <LegalSection title="7. Sanciones">
        <p>Según la gravedad y la reincidencia, la organización podrá aplicar:</p>
        <ul>
          <li>Advertencias.</li>
          <li>Suspensiones.</li>
          <li>Pérdida del derecho a premios.</li>
          <li>Descalificación de la competición.</li>
        </ul>
        <p>Para el flameo y las faltas ordinarias se aplica un sistema progresivo:</p>
        <ul>
          <li>Primera infracción ordinaria: advertencia.</li>
          <li>Reincidencia: suspensión inicial de un día.</li>
          <li>Reincidencias posteriores: suspensiones progresivas.</li>
        </ul>
        <p>
          Las conductas graves, las trampas (programas o medios no permitidos por Riot Games) y la
          manipulación deliberada de resultados pueden justificar sanciones mayores, incluida la
          descalificación, según la evaluación de la organización. El detalle de cada sanción es
          información reservada de la administración.
        </p>
        <p className="sg-legal-pending">
          El efecto de una suspensión sobre las partidas ya jugadas o jugadas durante la suspensión se
          publicará en esta sección.
        </p>
      </LegalSection>

      <LegalSection title="8. Premios">
        <p>
          <strong>Pozo:</strong> participantes con pago confirmado × $15.000 CLP. Mientras no exista una
          cantidad confirmada de pagos, el pozo que muestra el sitio es una <strong>estimación</strong>.
        </p>
        <ul>
          <li><strong>Campeón general:</strong> 50 % del pozo.</li>
          <li><strong>Perseverancia:</strong> $15.000 CLP.</li>
          <li><strong>El Constante:</strong> $15.000 CLP.</li>
          <li>
            <strong>Especialista (OTP), Mejor KDA y Mejor Racha:</strong> se reparten en partes iguales el
            monto restante (pozo − Campeón general − Perseverancia − El Constante).
          </li>
        </ul>
        <p>
          Los montos se calculan en pesos enteros; los pesos sobrantes del redondeo se asignan en un orden
          fijo. Si el pozo no alcanza para la distribución, el sitio lo indica y no muestra montos.
        </p>

        <h3>Partidas válidas</h3>
        <p>
          Partidas de Ranked Solo/Duo jugadas dentro del periodo de la competición. No cuentan los remakes
          (partidas que terminan antes de los 5 minutos) ni las partidas repetidas. El día de cada partida
          se determina por su hora de inicio en Chile (America/Santiago).
        </p>

        <h3>Campeón general</h3>
        <p>Primer lugar del ranking general al cierre de la competición.</p>

        <h3>Especialista (OTP)</h3>
        <p>
          Mayor cantidad de victorias con un mismo campeón. Se considera el mejor campeón de cada
          participante con los mismos criterios. Desempates: 1) mayor win rate con ese campeón; 2) mayor
          KDA acumulado con ese campeón. No hay mínimo de partidas ni es necesario declarar el campeón.
        </p>

        <h3>Mejor KDA</h3>
        <p>
          Mayor KDA acumulado: (asesinatos totales + asistencias totales) / máx(1, muertes totales).
          Requiere <strong>más de 100 partidas válidas</strong> (con 100 no se cumple; con 101 sí).
          Desempate: mayor cantidad de partidas con KDA perfecto (0 muertes y al menos un asesinato o
          asistencia, sin importar el resultado).
        </p>

        <h3>Mejor Racha</h3>
        <p>
          Mayor cantidad de victorias consecutivas. Una derrota corta la racha; los remakes no la suman ni
          la cortan. Desempates: 1) segunda mejor racha (otra racha distinta); 2) mayor KDA acumulado
          durante la mejor racha (si hay varias rachas de igual longitud máxima, se considera la de mayor
          KDA).
        </p>

        <h3>Perseverancia</h3>
        <p>
          Penúltimo lugar del ranking general final entre quienes cumplen todos los requisitos: más de 100
          partidas válidas, al menos 5 partidas válidas en los últimos 7 días de la competición, no haber
          abandonado formalmente, no estar descalificado y no haber perdido el derecho a premios. Se
          conserva el orden del ranking. Si hay menos de dos participantes que cumplan, no se asigna. Si un
          empate impide identificar al penúltimo, lo resuelve la organización.
        </p>

        <h3>El Constante</h3>
        <p>
          Mayor cantidad de días distintos con al menos 3 partidas válidas (hora de Chile). Cada día suma
          como máximo un punto, sin importar el resultado de las partidas. Si hay empate en el primer
          lugar al cierre, el ganador se define por sorteo entre los empatados, con la misma probabilidad
          para todos, y el resultado se registra y publica de forma verificable.
        </p>

        <p>
          Mientras la competición está en curso, todas las clasificaciones son provisionales. En cualquier
          categoría, los empates que persistan tras los criterios indicados se muestran como posiciones
          compartidas y los resuelve la organización.
        </p>
        <p className="sg-legal-pending">
          La acumulación de varios premios por una misma persona y el destino de un premio sin ganador se
          publicarán en esta sección.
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
