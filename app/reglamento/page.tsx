import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { LegalSection, type LegalTocItem } from "@/components/LegalPage"
import { ANNOUNCED_DATES, EDITION_NUMBER, ENTRY_FEE_CLP, formatClp, OFFICIAL_EVENT_PERIOD } from "@/constants/edition"
import { EVENT_TIME_ZONE, formatCalendarLongDate } from "@/constants/events"
import { PLATFORMS, PLATFORM_IDS } from "@/constants/regions"
import { LEGAL_ROUTES } from "@/constants/site"
import { CONSTANT_MIN_GAMES_PER_DAY, PERSEVERANCE_LAST_DAYS, PERSEVERANCE_MIN_LAST_WEEK_GAMES } from "@/lib/activity"
import { KDA_MIN_VALID_GAMES, PERSEVERANCE_MIN_VALID_GAMES, SPECIALIST_MIN_CHAMPION_GAMES } from "@/lib/challenges"
import { REMAKE_MAX_DURATION_SECONDS } from "@/lib/matchRules"

export const metadata: Metadata = {
  title: "Reglamento | SoloGae",
  description: `Reglamento de SoloGae ${EDITION_NUMBER}, competición independiente de League of Legends.`,
}

// RF-103 — Solo normas de la competición. Uso del sitio → términos; datos personales → privacidad.
// Fechas, montos y umbrales salen de las constantes del torneo (no se duplican aquí).
// Ciclo 5 (RF-114, RF-124, RF-125): reglamento definitivo con las decisiones confirmadas por la
// organización; sin recuadros de "pendiente" para decisiones ya resueltas.

const TOC: readonly LegalTocItem[] = [
  { id: "informacion-general", title: "1. Información general" },
  { id: "requisitos", title: "2. Cuentas y requisitos" },
  { id: "inscripcion", title: "3. Inscripción, pagos y devoluciones" },
  { id: "funcionamiento", title: "4. Funcionamiento de la competición" },
  { id: "pozo", title: "5. Distribución del pozo" },
  { id: "categorias", title: "6. Categorías de premios" },
  { id: "asignacion", title: "7. Asignación de premios" },
  { id: "conducta", title: "8. Conducta competitiva" },
  { id: "sanciones", title: "9. Sanciones" },
  { id: "abandonos", title: "10. Abandonos y descalificaciones" },
  { id: "consultas", title: "11. Consultas" },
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
              <tr><th scope="row">Inicio</th><td>{formatCalendarLongDate(ANNOUNCED_DATES.start)}, a las 00:00</td></tr>
              <tr><th scope="row">Último día incluido</th><td>{formatCalendarLongDate(ANNOUNCED_DATES.end)}, hasta las 23:59:59</td></tr>
              <tr><th scope="row">Duración</th><td>{OFFICIAL_EVENT_PERIOD.days} días</td></tr>
              <tr><th scope="row">Recolección de pagos</th><td>Desde el {formatCalendarLongDate(ANNOUNCED_DATES.paymentsFrom)}</td></tr>
              <tr><th scope="row">Inscripción</th><td>{FEE} CLP</td></tr>
              <tr><th scope="row">Zona horaria oficial</th><td>Hora de Chile ({EVENT_TIME_ZONE})</td></tr>
              <tr><th scope="row">Servidores</th><td>Todos los servidores compatibles con la plataforma</td></tr>
              <tr><th scope="row">Ranking</th><td>Un único ranking general para todos los servidores</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Cuentan las partidas que comienzan desde el inicio hasta antes de las 00:00 del día siguiente al último día
          incluido (hora de Chile). Una partida que comienza a esa hora o después no cuenta.
        </p>
      </LegalSection>

      <LegalSection id="requisitos" title="2. Cuentas y requisitos">
        <ul>
          <li>Cada participante compite con <strong>una sola cuenta de competición propia</strong>.</li>
          <li>Está prohibido compartir la cuenta: solo puede jugarla su titular.</li>
          <li>No hay Elo mínimo para participar.</li>
          <li>
            <strong>Elo máximo:</strong> Maestro con 100 LP. Se evalúa sobre el historial de la{" "}
            <strong>cuenta principal</strong> del participante.
          </li>
          <li>
            Declarar la cuenta principal en la inscripción es <strong>obligatorio</strong>. La organización revisa cada
            caso de forma individual; no hay validación automática.
          </li>
          <li>
            Se recomienda competir con una <strong>cuenta nueva</strong>. También se admite una cuenta secundaria o una
            cuenta existente que, al momento de inscribirse, no supere Platino 1.
          </li>
          <li>
            La cuenta principal puede ser la cuenta de competición solo si la organización lo aprueba tras su evaluación
            individual.
          </li>
          <li>Se puede competir desde cualquier servidor compatible ({SERVERS}); todos comparten un único ranking.</li>
          <li>Cada participante debe respetar los Términos de Servicio de Riot Games.</li>
        </ul>
      </LegalSection>

      <LegalSection id="inscripcion" title="3. Inscripción, pagos y devoluciones">
        <h3>Inscripción</h3>
        <ul>
          <li>La inscripción se realiza mediante el formulario de Google que publica la organización.</li>
          <li>El formulario exige el Riot ID de la cuenta de competición y el de la cuenta principal.</li>
          <li>
            La inscripción y el pago deben completarse <strong>antes del inicio</strong> del torneo. No se aceptan
            inscripciones tardías.
          </li>
        </ul>
        <h3>Pagos</h3>
        <ul>
          <li>
            La inscripción cuesta {FEE} CLP y se paga desde el {formatCalendarLongDate(ANNOUNCED_DATES.paymentsFrom)}.
          </li>
          <li>Medios de pago: transferencia bancaria o, para participantes del extranjero, PayPal.</li>
          <li>
            Los datos de pago se entregan de forma privada a cada participante inscrito; no se publican en este sitio.
          </li>
          <li>El pozo se confirma al inicio del torneo, con los pagos verificados por la organización.</li>
        </ul>
        <h3>Devoluciones</h3>
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Situación</th><th>Devolución</th></tr>
            </thead>
            <tbody>
              <tr><td>Retiro del participante antes del inicio</td><td>Total</td></tr>
              <tr><td>Inscripción rechazada por la organización</td><td>Total</td></tr>
              <tr><td>Cancelación del torneo antes del inicio</td><td>Total</td></tr>
              <tr><td>Después del inicio del torneo</td><td>Sin devolución</td></tr>
            </tbody>
          </table>
        </div>
      </LegalSection>

      <LegalSection id="funcionamiento" title="4. Funcionamiento de la competición">
        <h3>Partidas válidas</h3>
        <ul>
          <li>Solo cuentan las partidas de SoloQ clasificatoria (Ranked Solo/Duo).</li>
          <li>La partida debe comenzar dentro del periodo de la competición, según la hora de Chile.</li>
          <li>
            No cuentan los <strong>remakes</strong> (partidas que terminan antes de los {REMAKE_MINUTES} minutos) ni las
            partidas repetidas.
          </li>
          <li>El día de cada partida se determina por su hora de inicio en Chile.</li>
          <li>
            No cuentan para ninguna categoría ni total del torneo las partidas que comienzan durante una{" "}
            <strong>suspensión</strong> (ver Sanciones).
          </li>
        </ul>

        <h3>Ranking general</h3>
        <p>
          El ranking ordena a los participantes por su rango en SoloQ: primero la liga y la división, y después los
          LP. Es el mismo criterio para todos los servidores. Ante igualdad de rango, división y LP se ordena por win
          rate exacto del torneo y luego por victorias válidas.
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

      <LegalSection id="pozo" title="5. Distribución del pozo">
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

        <h3>Categorías sin ganador</h3>
        <ul>
          <li>
            Si al cierre una categoría queda definitivamente sin ganador, su monto se reparte en partes iguales entre
            Mejor Racha, Especialista (OTP) y Mejor KDA, considerando solo las que tienen ganador.
          </li>
          <li>Si ninguna de esas tres tiene ganador, el monto se suma al Campeón general.</li>
          <li>Si no hay ningún ganador, el pozo queda pendiente de resolución de la organización.</li>
          <li>
            No se redistribuye durante el torneo ni mientras haya un empate o una resolución pendiente. Los montos se
            calculan en pesos enteros y la suma siempre es igual al pozo.
          </li>
        </ul>
        <p>
          Ejemplo con 20 pagos (pozo de $300.000): normalmente, Campeón general $150.000; Mejor Racha, Especialista y
          Mejor KDA $40.000 cada uno; Perseverancia y El Constante $15.000 cada uno. Si Perseverancia queda sin ganador,
          sus $15.000 se reparten: Mejor Racha, Especialista y Mejor KDA reciben $45.000 cada uno.
        </p>

        <h3>Premios compartidos</h3>
        <p>
          Solo Mejor Racha, Especialista (OTP) y Mejor KDA pueden compartirse, cuando el empate persiste tras sus
          desempates. Primero se aplica la redistribución y después el monto final se divide en partes iguales entre los
          ganadores, en pesos enteros; el sobrante se asigna en un orden fijo.
        </p>
      </LegalSection>

      <LegalSection id="categorias" title="6. Categorías de premios">
        <p>Mientras la competición está en curso, todas las clasificaciones son provisionales.</p>

        <h3>Campeón general</h3>
        <p>
          Gana quien ocupe el primer lugar elegible del ranking general al finalizar el torneo, según su rango y LP.
        </p>
        <ul>
          <li>Desempate: 1) rango; 2) división; 3) LP; 4) win rate exacto del torneo; 5) más victorias válidas.</li>
          <li>
            Si el empate persiste, la organización lo resuelve de forma explícita y verificable, y publica el registro.
            Nunca se decide por orden alfabético ni de inscripción.
          </li>
        </ul>

        <h3>Mejor Racha</h3>
        <p>Gana quien consiga la mayor cantidad de victorias consecutivas.</p>
        <ul>
          <li>Una derrota válida interrumpe la racha.</li>
          <li>Los remakes no suman ni interrumpen una racha.</li>
          <li>Desempate: 1) segunda mejor racha de victorias; 2) mayor KDA acumulado durante la mejor racha.</li>
          <li>Si el empate persiste, el premio se comparte.</li>
        </ul>

        <h3>Especialista (OTP)</h3>
        <p>
          Gana quien obtenga más victorias con un mismo campeón. No hay que declarar el campeón de antemano: se evalúan
          todos los campeones jugados.
        </p>
        <ul>
          <li>
            Requisito: al menos <strong>{SPECIALIST_MIN_CHAMPION_GAMES} partidas válidas con ese mismo campeón</strong>.
            Jugar muchas partidas repartidas entre varios campeones no basta.
          </li>
          <li>Desempate: 1) mayor porcentaje de victorias con ese campeón; 2) mayor KDA acumulado con ese campeón.</li>
          <li>Si el empate persiste, el premio se comparte.</li>
        </ul>

        <h3>Mejor KDA</h3>
        <p>Gana quien tenga el mayor KDA acumulado del torneo:</p>
        <p className="sg-legal-formula">KDA = (asesinatos + asistencias) / máximo entre 1 y muertes</p>
        <ul>
          <li>Se usan los totales acumulados de las partidas válidas.</li>
          <li>Requisito: al menos <strong>{KDA_MIN_VALID_GAMES} partidas válidas</strong>.</li>
          <li>Desempate: más partidas con KDA perfecto. Si el empate persiste, el premio se comparte.</li>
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
          <li>No haber ganado otro premio.</li>
        </ul>
        <p>
          Si un empate impide identificar al penúltimo, se desempata por más partidas válidas en la última semana y luego
          por más partidas válidas en total. Si persiste, queda pendiente de resolución de la organización. Si al cierre
          hay menos de dos participantes elegibles, la categoría no tiene ganador.
        </p>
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
            misma probabilidad para cada empatado. El sorteo se hace sobre los candidatos definitivos, después de aplicar
            las exclusiones de la sección 7. El resultado queda registrado y publicado.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="asignacion" title="7. Asignación de premios">
        <p>Los premios se asignan al cierre, en este orden:</p>
        <ol>
          <li>
            <strong>Campeón general.</strong> Quien lo gana no opta a ninguna otra categoría.
          </li>
          <li>
            <strong>Mejor Racha, Especialista (OTP) y Mejor KDA.</strong> Se pueden ganar varias a la vez, incluso las
            tres. El campeón general queda excluido.
          </li>
          <li>
            <strong>El Constante.</strong> Excluye al campeón general y a quienes ganaron Racha, Especialista o KDA.
          </li>
          <li>
            <strong>Perseverancia.</strong> Excluye a todos los ganadores anteriores.
          </li>
        </ol>
        <ul>
          <li>Quien gana un premio compartido también cuenta como ganador.</li>
          <li>
            Quien queda excluido conserva sus estadísticas en las clasificaciones; el premio pasa al siguiente
            participante elegible.
          </li>
          <li>
            Mientras un empate pendiente de resolución pueda cambiar el resultado de una etapa posterior, esa etapa
            tampoco es definitiva.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="conducta" title="8. Conducta competitiva">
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

      <LegalSection id="sanciones" title="9. Sanciones">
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
        <h3>Efecto de las suspensiones</h3>
        <ul>
          <li>
            Las partidas que comienzan durante una suspensión no cuentan para ninguna categoría, total ni requisito del
            torneo.
          </li>
          <li>Esas partidas no se borran del registro de la competición.</li>
          <li>El rango y los LP se mantienen tal como los informa Riot Games.</li>
          <li>Una suspensión, por sí sola, no quita el derecho a premios.</li>
        </ul>
      </LegalSection>

      <LegalSection id="abandonos" title="10. Abandonos y descalificaciones">
        <ul>
          <li>
            Quien abandona formalmente, es descalificado o pierde el derecho a premios no puede ganar las categorías con
            premio.
          </li>
          <li>Sus estadísticas pueden seguir visibles como parte del historial de la competición.</li>
          <li>En las clasificaciones de premios aparece identificado como no elegible.</li>
        </ul>
      </LegalSection>

      <LegalSection id="consultas" title="11. Consultas">
        <p>
          Si tienes dudas sobre el reglamento, escríbenos mediante el{" "}
          <Link href={`${LEGAL_ROUTES.contact}?motivo=reglamento`}>formulario de contacto</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
