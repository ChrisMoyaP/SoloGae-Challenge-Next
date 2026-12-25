import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { LegalSection, type LegalTocItem } from "@/components/LegalPage"
import { ANNOUNCED_DATES, EDITION_NUMBER, ENTRY_FEE_CLP, formatClp, OFFICIAL_EVENT_PERIOD } from "@/constants/edition"
import { EVENT_TIME_ZONE, formatCalendarLongDate } from "@/constants/events"
import { PLATFORMS, PLATFORM_IDS } from "@/constants/regions"
import { LEGAL_ROUTES } from "@/constants/site"
import { getPrizeCategory, type PrizeCategoryId } from "@/constants/prizes"
import { CONSTANT_MIN_GAMES_PER_DAY } from "@/lib/activity"
import { KDA_MIN_VALID_GAMES } from "@/lib/challenges"
import { REMAKE_MAX_DURATION_SECONDS } from "@/lib/matchRules"

export const metadata: Metadata = {
  title: "Reglamento | SoloGae",
  description: `Reglamento de SoloGae ${EDITION_NUMBER}, competición independiente de League of Legends.`,
}

// RF-103 — Solo normas de la competición. Uso del sitio → términos; datos personales → privacidad.
// Fechas, montos y umbrales salen de las constantes del torneo (no se duplican aquí).
// Ciclo 5 (RF-114, RF-124, RF-125): reglamento definitivo con las decisiones confirmadas por la
// organización; sin recuadros de "pendiente" para decisiones ya resueltas.
// Ciclo 6 (RF-C6-01…13): sin Perseverancia; Top 2; Especialista sin mínimo; KDA ≥ 100; requisitos de
// cuenta; DuoQ prohibido; cuenta única. Sin categoría de invitados: todo participante confirmado aporta su
// inscripción al pozo (decisión de la organización, cierre del ciclo 6).
// Revisión contra el PDF oficial del 10-dic-2026: cuenta nueva recomendada (no obligatoria), secciones 9–14
// separadas como en el PDF y reglas omitidas recuperadas. El PDF descargable (public/documentos/
// reglamento-sologae-2.pdf) se genera desde scripts/docs/reglamento-pdf.html y debe tener las mismas reglas:
// si cambias este archivo, actualiza esa plantilla y ejecuta `node scripts/docs/build-reglamento-pdf.mjs`.

const TOC: readonly LegalTocItem[] = [
  { id: "informacion-general", title: "1. Información general" },
  { id: "requisitos", title: "2. Cuentas y requisitos" },
  { id: "inscripcion", title: "3. Inscripción, pagos y devoluciones" },
  { id: "funcionamiento", title: "4. Funcionamiento de la competición" },
  { id: "pozo", title: "5. Distribución del pozo" },
  { id: "categorias", title: "6. Categorías de premios" },
  { id: "asignacion", title: "7. Asignación de premios" },
  { id: "conducta", title: "8. Conducta competitiva" },
  { id: "juego-limpio", title: "9. Verificación de identidad competitiva y juego limpio" },
  { id: "sanciones", title: "10. Sanciones generales" },
  { id: "duoq", title: "11. Prohibición de DuoQ" },
  { id: "suspensiones", title: "12. Efecto de las suspensiones" },
  { id: "abandonos", title: "13. Abandonos y descalificaciones" },
  { id: "consultas", title: "14. Consultas" },
  { id: "aceptacion", title: "15. Aceptación y situaciones excepcionales" },
  { id: "descarga", title: "Descargar el reglamento (PDF)" },
]

/** Documento PDF de referencia (copia estática en public/documentos). */
const RULES_PDF = "/documentos/reglamento-sologae-2.pdf"

const FEE = formatClp(ENTRY_FEE_CLP)
const REMAKE_MINUTES = REMAKE_MAX_DURATION_SECONDS / 60
const SERVERS = PLATFORM_IDS.map((id) => PLATFORMS[id].label).join(", ")

/** Monto fijo de una categoría desde la fuente única de premios (src/constants/prizes.ts). */
function fixedClp(id: PrizeCategoryId): string {
  const a = getPrizeCategory(id).allocation
  return formatClp(a.kind === "fixed" ? a.amount : 0)
}
const RUNNER_UP = fixedClp("runner_up")
const CONSTANT = fixedClp("constant")

export default function RulesPage() {
  return (
    <LegalPage
      title="REGLAMENTO"
      accent={`SOLOGAE ${EDITION_NUMBER}`}
      description="Normas de la competición: participación, partidas válidas, premios y conducta."
      toc={TOC}
    >
      <LegalSection id="informacion-general" title="1. Información general">
        <p>
          SoloGae {EDITION_NUMBER} es una competencia amistosa de League of Legends que premia el rendimiento, la
          constancia y el juego limpio dentro de un ambiente competitivo y respetuoso.
        </p>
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
          <li>
            Cada participante compite con <strong>una sola cuenta de competición</strong>, propia y declarada en la
            inscripción.
          </li>
          <li>No hay Elo mínimo para participar.</li>
          <li>
            <strong>Elo máximo:</strong> Maestro con 100 LP, considerando especialmente el historial de la{" "}
            <strong>cuenta principal</strong> del participante.
          </li>
          <li>
            Declarar la cuenta principal en la inscripción es <strong>obligatorio</strong>. La organización revisa
            manualmente la elegibilidad de cada participante; no hay validación automática.
          </li>
          <li>
            Se <strong>recomienda</strong> competir con una cuenta nueva, pero no es obligatorio. También se admite una
            cuenta secundaria o existente cuyo rango, al momento de inscribirse, sea <strong>Platino 1 o inferior</strong>,
            salvo aprobación expresa de la organización.
          </li>
          <li>
            La cuenta principal puede ser la cuenta de competición solo si la organización lo aprueba tras su evaluación
            individual.
          </li>
          <li>Está prohibido compartir la cuenta de competición: solo puede jugarla su titular.</li>
          <li>
            <strong>No se permite cambiar la cuenta de competición</strong> durante el torneo.
          </li>
          <li>Se puede competir desde cualquier servidor compatible ({SERVERS}); todos comparten un único ranking.</li>
          <li>Cada participante debe respetar los Términos de Servicio de Riot Games.</li>
        </ul>
      </LegalSection>

      <LegalSection id="inscripcion" title="3. Inscripción, pagos y devoluciones">
        <h3>Inscripción</h3>
        <ul>
          <li>La inscripción se realiza mediante el formulario oficial (Google Forms) que publica la organización.</li>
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
          <li>El pozo se confirma al inicio del torneo, con los participantes confirmados por la organización.</li>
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
          <li>Solo cuentan las partidas de SoloQ clasificatoria (cola Ranked Solo/Duo) jugadas con la cuenta inscrita.</li>
          <li>La partida debe comenzar dentro del periodo de la competición, según la hora de Chile.</li>
          <li>
            No cuentan los <strong>remakes</strong> (partidas que terminan antes de los {REMAKE_MINUTES} minutos) ni las
            partidas repetidas por un error técnico.
          </li>
          <li>El día de cada partida se determina por su hora de inicio en Chile.</li>
          <li>
            No cuentan para ninguna categoría ni total del torneo las partidas que comienzan durante una{" "}
            <strong>suspensión</strong> (ver la sección 12).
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

        <h3>Cierre del torneo</h3>
        <ul>
          <li>
            El rango definitivo de cada participante (liga, división y LP) se registra{" "}
            <strong>después de que termine su última partida iniciada dentro del periodo</strong>. Una partida que
            comenzó antes del cierre cuenta completa, aunque termine después.
          </li>
          <li>
            Después del cierre está <strong>prohibido iniciar nuevas partidas clasificatorias</strong> hasta que la
            organización confirme la captura del rango definitivo.
          </li>
          <li>
            Si no es posible determinar el rango correcto (por ejemplo, por partidas jugadas después del cierre), el caso
            queda en revisión administrativa. La organización no inventa ni reconstruye LP sin evidencia suficiente.
          </li>
          <li>
            Mientras la captura no esté completa, los resultados publicados son provisionales. Una vez aprobado el cierre,
            el ranking, las estadísticas y los ganadores definitivos no cambian por partidas posteriores.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="pozo" title="5. Distribución del pozo">
        <p>
          El pozo se forma con la inscripción de {FEE} CLP de cada participante confirmado y se confirma al inicio del
          torneo. La mitad se reserva al campeón general, se descuentan los dos premios fijos y el saldo se divide en tres
          partes iguales. Mientras la organización no confirme la cantidad de participantes, el sitio muestra un{" "}
          <strong>pozo estimado</strong>; el <strong>pozo confirmado</strong> considera a todos los participantes
          confirmados.
        </p>
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Categoría</th><th>Premio</th><th>Ejemplo: 20 participantes</th></tr>
            </thead>
            <tbody>
              <tr><td>Pozo total</td><td>100 %</td><td>$300.000</td></tr>
              <tr><td>Campeón general (Top 1)</td><td>50 % del pozo</td><td>$150.000</td></tr>
              <tr><td>Segundo lugar (Top 2)</td><td>{RUNNER_UP} CLP fijos</td><td>$30.000</td></tr>
              <tr><td>El Constante</td><td>{CONSTANT} CLP fijos</td><td>$15.000</td></tr>
              <tr><td>Mejor Racha</td><td>1/3 del saldo</td><td>$35.000</td></tr>
              <tr><td>Especialista (OTP)</td><td>1/3 del saldo</td><td>$35.000</td></tr>
              <tr><td>Mejor KDA</td><td>1/3 del saldo</td><td>$35.000</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Los montos de las categorías variables dependen del pozo final. Se calculan en pesos enteros y, si queda un
          sobrante por redondeo, se asigna en un orden fijo.
        </p>

        <h3>Pozo insuficiente</h3>
        <p>
          Condición excepcional: si el pozo no alcanza para cubrir el 50 % del campeón y los premios fijos (menos de 6
          participantes con la inscripción actual), el Campeón general conserva su 50 % y el saldo se asigna en este orden de
          prioridad:
        </p>
        <ol>
          <li>Top 2, hasta {RUNNER_UP} CLP.</li>
          <li>El Constante, hasta {CONSTANT} CLP.</li>
          <li>Lo que quede, en partes iguales entre Mejor Racha, Especialista (OTP) y Mejor KDA.</li>
        </ol>
        <p>
          En ese caso una categoría puede recibir un premio reducido o de $0, y el sitio lo indica junto al monto. Nunca
          hay montos negativos y la suma de los premios es siempre igual al pozo. Ejemplo con 5 participantes (pozo de $75.000):
          Campeón general $37.500; Top 2 $30.000; El Constante $7.500; Mejor Racha, Especialista y Mejor KDA $0.
        </p>

        <h3>Categorías sin ganador</h3>
        <ul>
          <li>
            Si al cierre una categoría queda definitivamente sin ganador, su monto se reparte en partes iguales entre
            Mejor Racha, Especialista (OTP) y Mejor KDA, considerando solo las que tienen ganador.
          </li>
          <li>El Campeón general conserva su 50 % del pozo: no recibe montos redistribuidos.</li>
          <li>
            Si ninguna de esas tres tiene ganador, el monto queda pendiente de resolución de la organización. El sitio
            distingue los montos asignados a ganadores de los montos pendientes de resolución.
          </li>
          <li>
            No se redistribuye durante el torneo ni mientras haya un empate o una resolución pendiente. Los montos se
            calculan en pesos enteros y la suma siempre es igual al pozo.
          </li>
        </ul>
        <p>
          Ejemplo con 20 participantes (pozo de $300.000): Campeón general $150.000; Top 2 $30.000; El Constante $15.000;
          Mejor Racha, Especialista y Mejor KDA $35.000 cada uno. Si El Constante quedara sin ganador, sus $15.000 se
          repartirían: Mejor Racha, Especialista y Mejor KDA recibirían $40.000 cada uno.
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

        <h3>Top 2</h3>
        <p>
          Premio de {RUNNER_UP} CLP para quien ocupe el segundo lugar elegible del ranking general al finalizar el
          torneo, después del campeón general.
        </p>
        <ul>
          <li>Se aplican los mismos desempates del campeón general.</li>
          <li>Puede ganar además Mejor Racha, Especialista (OTP) y Mejor KDA, pero no El Constante.</li>
          <li>Si un participante no tiene derecho a premios, el premio pasa al siguiente participante elegible del ranking.</li>
        </ul>

        <h3>Mejor Racha</h3>
        <p>Gana quien consiga la mayor cantidad de victorias consecutivas.</p>
        <ul>
          <li>Una derrota válida interrumpe la racha.</li>
          <li>Los remakes no suman ni la interrumpen, salvo los que provoque el participante por AFK.</li>
          <li>
            Tampoco una derrota por rendición con un compañero AFK o por conducta grave de un compañero, según Riot; si el responsable fue el participante, sí la interrumpe. Cuenta como derrota en los totales.
          </li>
          <li>Desempate: 1) segunda mejor racha de victorias; 2) mayor KDA acumulado durante la mejor racha.</li>
          <li>Si el empate persiste, el premio se comparte.</li>
        </ul>

        <h3>Especialista (OTP)</h3>
        <p>
          Gana quien obtenga más victorias con un mismo campeón. No hay que declarar el campeón de antemano: se evalúan
          todos los campeones jugados.
        </p>
        <ul>
          <li>No hay mínimo de partidas con el campeón: cuenta la mayor cantidad de victorias con un mismo campeón.</li>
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

        <h3>El Constante</h3>
        <p>
          Premio de {CONSTANT} CLP, con un único ganador, para quien juegue más días distintos con al menos{" "}
          {CONSTANT_MIN_GAMES_PER_DAY} partidas válidas.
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
        <p>Las clasificaciones son provisionales durante el torneo. Los premios se asignan al cierre con estas reglas de acumulación:</p>
        <ol>
          <li>
            <strong>Campeón general (Top 1).</strong> Quien lo gana no opta a ninguna otra categoría.
          </li>
          <li>
            <strong>Top 2.</strong> Puede ganar además Mejor Racha, Especialista (OTP) y Mejor KDA, pero no El Constante.
          </li>
          <li>
            <strong>Mejor Racha, Especialista (OTP) y Mejor KDA.</strong> Se pueden ganar varias a la vez, incluso las
            tres, y también junto con El Constante. El campeón general queda excluido.
          </li>
          <li>
            <strong>El Constante.</strong> Tiene un único ganador. Excluye al Top 1 y al Top 2; quien gana Racha,
            Especialista o KDA también puede ganarlo.
          </li>
        </ol>
        <ul>
          <li>Quien gana un premio compartido también cuenta como ganador.</li>
          <li>
            Quien queda excluido conserva sus estadísticas en las clasificaciones; el premio pasa al siguiente
            participante elegible.
          </li>
          <li>
            Los resultados afectados por empates o revisiones pendientes no son definitivos hasta su resolución. Mientras
            un empate pendiente pueda cambiar el resultado de una etapa posterior, esa etapa tampoco es definitiva.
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
          <li>Jugar DuoQ con la cuenta inscrita durante el torneo (ver la sección 11).</li>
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

      {/* Ciclo 8: prevención del eloboosting. Gestión manual en Discord; sin sanciones nuevas ni registros automáticos. */}
      <LegalSection id="juego-limpio" title="9. Verificación de identidad competitiva y juego limpio">
        <p>
          SoloGae es un torneo basado en la confianza, la honestidad y el respeto entre sus participantes. Cada jugador deberá disputar personalmente sus partidas en la cuenta registrada, quedando prohibido permitir que terceros jueguen en su nombre.
        </p>
        <p>
          Con el objetivo de prevenir el eloboosting, evitar malos entendidos y garantizar una buena experiencia competitiva, los participantes deberán cumplir con alguna de las siguientes modalidades, en orden de preferencia:
        </p>
        <ol>
          <li>
            <strong>Transmisión pública:</strong> transmitir sus partidas a través del canal de Twitch, Kick o YouTube registrado en el torneo.
          </li>
          <li>
            <strong>Transmisión mediante Discord:</strong> si no puede transmitir públicamente, podrá conectarse al servidor de Discord que proporcionará la organización y compartir allí sus partidas.
          </li>
          <li>
            <strong>Registro de actividad:</strong> si su equipo no permite jugar y transmitir simultáneamente, deberá realizar un check-in antes de comenzar su sesión de juego y un check-out al finalizarla, utilizando el canal de Discord habilitado para este propósito.
          </li>
        </ol>
        <p>El check-in y el check-out se realizan por sesión de juego, no por cada partida. La organización proporcionará posteriormente el servidor y los canales de Discord.</p>
        <p>Estas medidas buscan fomentar la transparencia y prevenir irregularidades, entendiendo las distintas posibilidades técnicas de cada participante.</p>
        <p>
          Confiamos en la buena fe de todos los jugadores y esperamos que nadie aproveche estas facilidades para obtener ventajas indebidas. Nuestro objetivo es disfrutar de una competencia sana, justa y entretenida.
        </p>
      </LegalSection>

      <LegalSection id="sanciones" title="10. Sanciones generales">
        <p>La organización evalúa cada caso. Para el flameo se aplica un sistema progresivo; el DuoQ tiene una sanción fija:</p>
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Situación</th><th>Sanción</th></tr>
            </thead>
            <tbody>
              <tr><td>Primera infracción de flameo</td><td>Advertencia</td></tr>
              <tr><td>Reincidencia</td><td>Suspensión de un día</td></tr>
              <tr><td>Nuevas reincidencias</td><td>Suspensiones progresivamente mayores</td></tr>
              <tr><td>DuoQ intencional confirmado</td><td>Suspensión de un día (los LP no se descuentan)</td></tr>
              <tr><td>Infracciones graves</td><td>Posible pérdida del derecho a premios o descalificación</td></tr>
            </tbody>
          </table>
        </div>
        <p>No se aplican sanciones automáticas basadas únicamente en estadísticas o en coincidencias de partidas.</p>
      </LegalSection>

      <LegalSection id="duoq" title="11. Prohibición de DuoQ durante el torneo">
        <p>La cuenta inscrita debe competir de forma individual durante todo el periodo oficial del torneo.</p>
        <ul>
          <li>
            Está prohibido ingresar a la cola clasificatoria formando <strong>dúo</strong> con cualquier otro jugador
            usando la cuenta inscrita, participe o no en SoloGae {EDITION_NUMBER}.
          </li>
          <li>
            El sistema puede detectar cuando dos participantes aparecen en una misma partida. Aparecer en una, dos o
            hasta tres partidas seguidas <strong>no constituye sanción automática</strong>: la coincidencia puede ser
            casual.
          </li>
          <li>
            Si se detectan coincidencias reiteradas o sospechosas, la organización puede realizar una revisión manual,
            incluidos VODs de streams u otras evidencias disponibles, para determinar si existió DuoQ real o una
            casualidad.
          </li>
          <li>
            Si la revisión confirma DuoQ con la cuenta inscrita durante el torneo, se aplica una{" "}
            <strong>suspensión de un día</strong>. Si la coincidencia fue casual, no hay sanción.
          </li>
          <li>
            Los LP obtenidos y las partidas disputadas se mantienen: no se restan LP ni se invalidan partidas por esta
            causa, aunque exista sanción.
          </li>
          <li>
            Jugar DuoQ con otra cuenta, o fuera del periodo del torneo, está permitido: la prohibición solo afecta a la
            cuenta inscrita durante la competición.
          </li>
          <li>El sitio no marca partidas como válidas o inválidas por DuoQ: la revisión y la sanción son manuales.</li>
        </ul>
      </LegalSection>

      <LegalSection id="suspensiones" title="12. Efecto de las suspensiones">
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

      <LegalSection id="abandonos" title="13. Abandonos y descalificaciones">
        <ul>
          <li>
            Quien abandona formalmente, es descalificado o pierde el derecho a premios no puede ganar las categorías con
            premio.
          </li>
          <li>Sus estadísticas pueden seguir visibles como parte del historial de la competición.</li>
          <li>En las clasificaciones de premios aparece identificado como no elegible.</li>
        </ul>
      </LegalSection>

      <LegalSection id="consultas" title="14. Consultas">
        <p>
          Si tienes dudas sobre el reglamento, escríbenos mediante el{" "}
          <Link href={`${LEGAL_ROUTES.contact}?motivo=reglamento`}>formulario de contacto</Link>, el medio oficial
          definido por la organización.
        </p>
        <p>
          Para denuncias o revisiones, se recomienda adjuntar evidencia completa: identificación de la partida, fecha,
          contexto y, cuando exista, capturas o VODs.
        </p>
      </LegalSection>

      <LegalSection id="aceptacion" title="15. Aceptación y situaciones excepcionales">
        <ul>
          <li>La inscripción implica aceptar íntegramente este reglamento.</li>
          <li>
            La organización puede resolver situaciones no previstas, errores de sincronización, empates persistentes o
            incidencias técnicas con criterios transparentes y verificables, sin alterar de forma retroactiva la
            competición en perjuicio de los participantes.
          </li>
          <li>SoloGae es una competición independiente y no cuenta con el respaldo de Riot Games.</li>
        </ul>
      </LegalSection>

      <LegalSection id="descarga" title="Descargar el reglamento (PDF)">
        <p>
          <a href={RULES_PDF} download className="sg-legal-download" data-testid="rules-pdf">
            Descargar el reglamento en PDF
          </a>{" "}
          (actualizado el 19 de diciembre de 2026, 7 páginas). El documento contiene las mismas reglas de esta página.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
