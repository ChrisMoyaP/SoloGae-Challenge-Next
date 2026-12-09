import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { LegalPending, LegalSection, type LegalTocItem } from "@/components/LegalPage"
import { ANNOUNCED_DATES, EDITION_NUMBER, ENTRY_FEE_CLP, formatClp } from "@/constants/edition"
import { EVENT_TIME_ZONE, formatCalendarLongDate } from "@/constants/events"
import { PLATFORMS, PLATFORM_IDS } from "@/constants/regions"
import { LEGAL_ROUTES } from "@/constants/site"
import { CONSTANT_MIN_GAMES_PER_DAY, PERSEVERANCE_LAST_DAYS, PERSEVERANCE_MIN_LAST_WEEK_GAMES } from "@/lib/activity"
import { KDA_MIN_VALID_GAMES, PERSEVERANCE_MIN_VALID_GAMES } from "@/lib/challenges"
import { REMAKE_MAX_DURATION_SECONDS } from "@/lib/matchRules"

export const metadata: Metadata = {
  title: "Reglamento | SoloGae",
  description: `Reglamento de SoloGae ${EDITION_NUMBER}, competición independiente de League of Legends.`,
}

// RF-103 — Solo normas de la competición. Uso del sitio → términos; datos personales → privacidad.
// Fechas, montos y umbrales salen de las constantes del torneo (no se duplican aquí).
// Los puntos sin decisión de la organización se muestran como pendientes (docs/PENDIENTES_LEGALES.md).

const TOC: readonly LegalTocItem[] = [
  { id: "informacion-general", title: "1. Información general" },
  { id: "requisitos", title: "2. Requisitos de participación" },
  { id: "funcionamiento", title: "3. Funcionamiento de la competición" },
  { id: "pozo", title: "4. Distribución del pozo" },
  { id: "categorias", title: "5. Categorías de premios" },
  { id: "conducta", title: "6. Conducta competitiva" },
  { id: "sanciones", title: "7. Sanciones" },
  { id: "abandonos", title: "8. Abandonos y descalificaciones" },
  { id: "pendientes", title: "9. Decisiones pendientes" },
  { id: "consultas", title: "10. Consultas" },
]

const FEE = formatClp(ENTRY_FEE_CLP)
const REMAKE_MINUTES = REMAKE_MAX_DURATION_SECONDS / 60
const SERVERS = PLATFORM_IDS.map((id) => PLATFORMS[id].label).join(", ")

export default function RulesPage() {
  return (
    <LegalPage
      title="REGLAMENTO"
      accent={`SOLOGAE ${EDITION_NUMBER}`}
      description="Normas de la competición: participación, partidas válidas, premios y conducta."
      toc={TOC}
    >
      <LegalSection id="informacion-general" title="1. Información general">
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <tbody>
              <tr><th scope="row">Nombre</th><td>SoloGae {EDITION_NUMBER}</td></tr>
              <tr><th scope="row">Juego</th><td>League of Legends</td></tr>
              <tr><th scope="row">Modalidad</th><td>SoloQ clasificatoria (Ranked Solo/Duo)</td></tr>
              <tr><th scope="row">Inicio</th><td>{formatCalendarLongDate(ANNOUNCED_DATES.start)}</td></tr>
              <tr><th scope="row">Finalización</th><td>{formatCalendarLongDate(ANNOUNCED_DATES.end)}</td></tr>
              <tr><th scope="row">Recolección de pagos</th><td>Desde el {formatCalendarLongDate(ANNOUNCED_DATES.paymentsFrom)}</td></tr>
              <tr><th scope="row">Inscripción</th><td>{FEE} CLP</td></tr>
              <tr><th scope="row">Zona horaria oficial</th><td>Hora de Chile ({EVENT_TIME_ZONE})</td></tr>
              <tr><th scope="row">Servidores</th><td>Se puede participar desde distintos servidores</td></tr>
              <tr><th scope="row">Ranking</th><td>Un único ranking general para todos los servidores</td></tr>
            </tbody>
          </table>
        </div>
        <LegalPending>
          Las horas exactas de inicio y cierre las confirmará la organización antes del comienzo.
        </LegalPending>
      </LegalSection>

      <LegalSection id="requisitos" title="2. Requisitos de participación">
        <ul>
          <li>Cada participante inscribe el <strong>Riot ID</strong> de la cuenta con la que compite.</li>
          <li>
            Cuando la organización lo solicite, el participante informa también su <strong>cuenta principal</strong>,
            para revisar la elegibilidad.
          </li>
          <li>La organización revisa la elegibilidad de cada cuenta antes de aceptar la inscripción.</li>
          <li>Se permite <strong>una sola cuenta de competición</strong> por participante.</li>
          <li>Está prohibido compartir la cuenta: solo puede jugarla su titular.</li>
          <li>No hay Elo mínimo para participar.</li>
          <li>
            La plataforma puede seguir cuentas de estos servidores: {SERVERS}. La organización confirma en la
            inscripción qué servidores se admiten.
          </li>
          <li>Cada participante debe respetar los Términos de Servicio de Riot Games.</li>
        </ul>
        <LegalPending>
          Pendiente de confirmación por la organización: el <strong>Elo máximo</strong> permitido y si la cuenta de
          competición puede ser la cuenta habitual del jugador o debe ser una cuenta nueva o sin clasificar.
        </LegalPending>
      </LegalSection>

      <LegalSection id="funcionamiento" title="3. Funcionamiento de la competición">
        <h3>Partidas válidas</h3>
        <ul>
          <li>Solo cuentan las partidas de SoloQ clasificatoria (Ranked Solo/Duo).</li>
          <li>La partida debe comenzar dentro del periodo de la competición, según la hora de Chile.</li>
          <li>
            No cuentan los <strong>remakes</strong> (partidas que terminan antes de los {REMAKE_MINUTES} minutos) ni las
            partidas repetidas.
          </li>
          <li>El día de cada partida se determina por su hora de inicio en Chile.</li>
        </ul>

        <h3>Ranking general</h3>
        <p>
          El ranking ordena a los participantes por su rango en SoloQ: primero la liga y la división, y después los
          LP. Es el mismo criterio para todos los servidores.
        </p>

        <h3>Origen y actualización de los datos</h3>
        <p>
          El rango, los LP y las partidas se obtienen de la API oficial de Riot Games. Las estadísticas se actualizan
          de forma periódica, no al instante.
        </p>
        <p>
          Los retrasos o errores técnicos de la plataforma no cambian las reglas: si un dato publicado no coincide con
          una partida válida, la organización lo revisa y corrige.
        </p>
      </LegalSection>

      <LegalSection id="pozo" title="4. Distribución del pozo">
        <p>
          El pozo se forma con las inscripciones pagadas ({FEE} CLP por participante). Mientras no haya una cantidad
          confirmada de pagos, el sitio muestra un <strong>pozo estimado</strong>; el <strong>pozo confirmado</strong>{" "}
          considera solo los pagos verificados por la organización.
        </p>
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Categoría</th><th>Premio</th></tr>
            </thead>
            <tbody>
              <tr><td>Campeón general</td><td>50 % del pozo</td></tr>
              <tr><td>Perseverancia</td><td>{FEE} CLP</td></tr>
              <tr><td>El Constante</td><td>{FEE} CLP</td></tr>
              <tr><td>Mejor Racha, Especialista (OTP) y Mejor KDA</td><td>El monto restante, en partes iguales</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Los montos de las categorías variables dependen del pozo final. Se calculan en pesos enteros y, si queda un
          sobrante por redondeo, se asigna en un orden fijo.
        </p>
      </LegalSection>

      <LegalSection id="categorias" title="5. Categorías de premios">
        <p>Mientras la competición está en curso, todas las clasificaciones son provisionales.</p>

        <h3>Campeón general</h3>
        <p>
          Gana quien ocupe el primer lugar elegible del ranking general al finalizar el torneo, según su rango y LP.
        </p>

        <h3>Mejor Racha</h3>
        <p>Gana quien consiga la mayor cantidad de victorias consecutivas.</p>
        <ul>
          <li>Una derrota válida interrumpe la racha.</li>
          <li>Los remakes no suman ni interrumpen una racha.</li>
          <li>Desempate: 1) segunda mejor racha de victorias; 2) mayor KDA acumulado durante la mejor racha.</li>
        </ul>

        <h3>Especialista (OTP)</h3>
        <p>
          Gana quien obtenga más victorias con un mismo campeón. No hay que declarar el campeón de antemano ni jugar un
          mínimo de partidas con él.
        </p>
        <ul>
          <li>Desempate: 1) mayor porcentaje de victorias con ese campeón; 2) mayor KDA acumulado con ese campeón.</li>
        </ul>

        <h3>Mejor KDA</h3>
        <p>Gana quien tenga el mayor KDA acumulado del torneo:</p>
        <p className="sg-legal-formula">KDA = (asesinatos + asistencias) / máximo entre 1 y muertes</p>
        <ul>
          <li>Se usan los totales acumulados de las partidas válidas.</li>
          <li>Requisito: al menos <strong>{KDA_MIN_VALID_GAMES} partidas válidas</strong>.</li>
          <li>Desempate: más partidas con KDA perfecto.</li>
          <li>
            Una partida es perfecta con cero muertes y al menos un asesinato o una asistencia. Una partida 0/0/0 no es
            perfecta.
          </li>
        </ul>

        <h3>Perseverancia</h3>
        <p>
          Premio de {FEE} CLP para el <strong>penúltimo participante elegible</strong> del ranking final. No es
          necesariamente el penúltimo lugar absoluto: se considera solo a quienes cumplen todos los requisitos.
        </p>
        <ul>
          <li>Al menos {PERSEVERANCE_MIN_VALID_GAMES} partidas válidas.</li>
          <li>
            Al menos {PERSEVERANCE_MIN_LAST_WEEK_GAMES} partidas válidas durante los últimos {PERSEVERANCE_LAST_DAYS} días
            oficiales del torneo.
          </li>
          <li>No haber abandonado formalmente.</li>
          <li>No estar descalificado.</li>
          <li>Mantener el derecho a premios.</li>
        </ul>
        <p>La elegibilidad es provisional hasta que finaliza la competición.</p>

        <h3>El Constante</h3>
        <p>
          Premio de {FEE} CLP para quien juegue más días distintos con al menos {CONSTANT_MIN_GAMES_PER_DAY} partidas
          válidas.
        </p>
        <ul>
          <li>Cada día suma como máximo un punto; jugar más de {CONSTANT_MIN_GAMES_PER_DAY} partidas no suma más.</li>
          <li>Da igual si las partidas son victorias o derrotas.</li>
          <li>Los días se cuentan en hora de Chile. Los remakes no cuentan.</li>
          <li>
            Si hay empate en el primer lugar, el ganador se define con el sorteo verificable de la organización, con la
            misma probabilidad para cada empatado. El resultado queda registrado y publicado.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="conducta" title="6. Conducta competitiva">
        <p>Están prohibidas, dentro y fuera del juego, las siguientes conductas:</p>
        <ul className="sg-legal-columns">
          <li>Hostigamiento y acoso.</li>
          <li>Insultos reiterados.</li>
          <li>
            Flameo sostenido (<em>flamear</em>: insultar o provocar de forma continuada a otros jugadores).
          </li>
          <li>Discriminación.</li>
          <li>Amenazas.</li>
          <li>Uso de trampas o programas no permitidos.</li>
          <li>Compartir cuentas.</li>
          <li>
            <em>Boosting</em> (que otra persona juegue la cuenta para subir su rango).
          </li>
          <li>Manipulación de resultados.</li>
          <li>Coordinar derrotas o victorias con otras personas.</li>
          <li>Trolear deliberadamente.</li>
          <li>Abandonar partidas deliberadamente.</li>
          <li>Sabotear intencionalmente el rendimiento del equipo.</li>
          <li>
            Perder partidas a propósito, incluido el <em>feeding</em> intencional (morir a propósito).
          </li>
        </ul>
        <p>
          Una expresión aislada de frustración no es lo mismo que una discusión sostenida con insultos o conductas de
          hostigamiento. Cada situación se evalúa según su contexto y las evidencias disponibles.
        </p>
        <p>Una mala partida, un KDA negativo o una racha de derrotas no son, por sí solos, una infracción.</p>
      </LegalSection>

      <LegalSection id="sanciones" title="7. Sanciones">
        <p>La organización evalúa cada caso. Para el flameo se aplica un sistema progresivo:</p>
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Situación</th><th>Sanción</th></tr>
            </thead>
            <tbody>
              <tr><td>Primera infracción de flameo</td><td>Advertencia</td></tr>
              <tr><td>Reincidencia</td><td>Suspensión de un día</td></tr>
              <tr><td>Nuevas reincidencias</td><td>Suspensiones progresivamente mayores</td></tr>
              <tr><td>Infracciones graves</td><td>Posible pérdida del derecho a premios o descalificación</td></tr>
            </tbody>
          </table>
        </div>
        <p>No se aplican sanciones automáticas basadas solo en estadísticas.</p>
      </LegalSection>

      <LegalSection id="abandonos" title="8. Abandonos y descalificaciones">
        <ul>
          <li>
            Quien abandona formalmente, es descalificado o pierde el derecho a premios no puede ganar las categorías con
            premio.
          </li>
          <li>Sus estadísticas pueden seguir visibles como parte del historial de la competición.</li>
          <li>En las clasificaciones de premios aparece identificado como no elegible.</li>
        </ul>
      </LegalSection>

      <LegalSection id="pendientes" title="9. Decisiones pendientes">
        <p>
          La organización aún debe confirmar los siguientes puntos. Se publicarán aquí antes de la versión definitiva del
          reglamento:
        </p>
        <ul className="sg-legal-columns">
          <li>Elo máximo permitido.</li>
          <li>Requisitos definitivos de la cuenta de competición.</li>
          <li>Horas exactas de inicio y cierre.</li>
          <li>Efecto de las suspensiones sobre las partidas.</li>
          <li>Si una misma persona puede ganar más de un premio.</li>
          <li>Destino de un premio sin ganador.</li>
          <li>Política de devoluciones.</li>
          <li>Resolución de empates no contemplados.</li>
        </ul>
      </LegalSection>

      <LegalSection id="consultas" title="10. Consultas">
        <p>
          Si tienes dudas sobre el reglamento, escríbenos mediante el{" "}
          <Link href={`${LEGAL_ROUTES.contact}?motivo=reglamento`}>formulario de contacto</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
