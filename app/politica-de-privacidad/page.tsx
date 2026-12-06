import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { ContactInfo, LegalSection } from "@/components/LegalPage"
import { LEGAL_ROUTES } from "@/constants/site"

export const metadata: Metadata = {
  title: "Política de privacidad | SoloGae",
  description: "Qué información trata SoloGae, cómo se obtiene y para qué se utiliza.",
}

// Redactada a partir de la implementación actual (esquema en app/api/setup, ingesta en
// src/lib/ingest, integraciones Riot/Twitch y almacenamiento del navegador). Si cambia lo
// que se recopila, esta página debe actualizarse.
export default function PrivacyPage() {
  return (
    <LegalPage
      title="POLÍTICA DE"
      accent="PRIVACIDAD"
      description="Qué información trata SoloGae, cómo se obtiene, para qué se utiliza y qué se publica."
    >
      <LegalSection title="1. Alcance">
        <p>
          Esta política describe la información que trata el sitio de SoloGae, una competición
          independiente de League of Legends. El sitio no tiene registro de usuarios ni inicio
          de sesión: los visitantes pueden consultarlo sin entregar datos personales.
        </p>
      </LegalSection>

      <LegalSection title="2. Información de los participantes">
        <p>
          La administración registra a los participantes inscritos en cada edición. El sitio no
          cuenta con un formulario de inscripción propio. Para cada participante se almacena:
        </p>
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr>
                <th>Dato</th>
                <th>Origen</th>
                <th>¿Es público en el sitio?</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Riot ID (nombre de invocador y etiqueta)</td>
                <td>Entregado en la inscripción</td>
                <td>Sí</td>
              </tr>
              <tr>
                <td>Alias dentro de la competición</td>
                <td>Entregado en la inscripción</td>
                <td>Sí</td>
              </tr>
              <tr>
                <td>Usuario de Twitch (opcional)</td>
                <td>Entregado en la inscripción</td>
                <td>Sí, junto con el estado de transmisión en vivo</td>
              </tr>
              <tr>
                <td>PUUID (identificador de cuenta de Riot Games)</td>
                <td>API de Riot Games</td>
                <td>No se muestra en pantalla; puede incluirse en respuestas técnicas del sitio</td>
              </tr>
              <tr>
                <td>Rango, división y League Points de Ranked Solo/Duo</td>
                <td>API de Riot Games</td>
                <td>Sí</td>
              </tr>
              <tr>
                <td>Registro diario del rango (historial de progreso)</td>
                <td>API de Riot Games</td>
                <td>Sí</td>
              </tr>
              <tr>
                <td>
                  Partidas de Ranked Solo/Duo jugadas durante la competición: campeón, resultado,
                  asesinatos, muertes, asistencias, duración, posición, súbditos, objetos, runa
                  principal, participación en asesinatos y daño por minuto
                </td>
                <td>API de Riot Games</td>
                <td>Sí</td>
              </tr>
              <tr>
                <td>Estado de participación (activo o retirado)</td>
                <td>Administración</td>
                <td>Sí</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          A partir de estos datos el sitio calcula estadísticas competitivas (ranking, tasa de
          victorias, récords, mejores días, coincidencias entre participantes y una predicción de
          ganador).
        </p>
        <p className="sg-legal-pending">
          La información adicional que la organización solicite fuera del sitio durante la
          inscripción (por ejemplo, datos de contacto o de pago) y su tratamiento se detallarán
          en esta sección.
        </p>
      </LegalSection>

      <LegalSection title="3. Información de otros jugadores en las partidas">
        <p>
          Las partidas registradas incluyen a los diez jugadores de cada partida. Para mostrar la
          composición de los equipos, el sitio almacena y muestra, para cada jugador de la
          partida, su nombre de Riot ID, el campeón utilizado y su equipo, junto con su PUUID
          (que no se muestra en pantalla). Esto incluye a jugadores que no participan en SoloGae.
        </p>
      </LegalSection>

      <LegalSection title="4. Cómo se obtiene la información">
        <ul>
          <li>
            <strong>Inscripción:</strong> Riot ID, alias y usuario de Twitch son registrados por
            la administración.
          </li>
          <li>
            <strong>API de Riot Games:</strong> el servidor del sitio consulta periódicamente la
            cuenta, el rango y las partidas de Ranked Solo/Duo de los participantes inscritos.
          </li>
          <li>
            <strong>API de Twitch:</strong> se consulta si los participantes con usuario de Twitch
            registrado están transmitiendo y la vista previa de su transmisión.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Para qué se utiliza">
        <ul>
          <li>Publicar el ranking, las estadísticas y las partidas de la competición.</li>
          <li>Mostrar la evolución del rango de cada participante durante la competición.</li>
          <li>Indicar qué participantes están transmitiendo en Twitch.</li>
          <li>Administrar la competición conforme al <Link href={LEGAL_ROUTES.rules}>reglamento</Link>.</li>
        </ul>
        <p>La información no se vende ni se utiliza con fines publicitarios.</p>
      </LegalSection>

      <LegalSection title="6. Información de los visitantes">
        <ul>
          <li>
            <strong>Sin cookies propias:</strong> el sitio no crea cookies propias ni utiliza
            herramientas de analítica o publicidad.
          </li>
          <li>
            <strong>Almacenamiento local del navegador:</strong> la lista de jugadores que marcas
            como favoritos se guarda solo en tu navegador (localStorage) y no se envía al sitio.
            El sitio también guarda temporalmente en tu navegador (sessionStorage) datos públicos
            del ranking para evitar consultas repetidas.
          </li>
          <li>
            <strong>Dirección IP:</strong> se utiliza de forma temporal para limitar la cantidad
            de solicitudes por minuto a los servicios del sitio. El proveedor de alojamiento
            puede registrar datos técnicos de acceso según sus propias políticas.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="7. Servicios externos">
        <ul>
          <li>
            <strong>Riot Games:</strong> origen de los datos del juego. Las imágenes de campeones,
            emblemas e íconos se cargan desde servidores de Riot Games (Data Dragon) y Community
            Dragon, por lo que tu navegador se conecta directamente a ellos.
          </li>
          <li>
            <strong>Twitch:</strong> estado de las transmisiones. Si abres un stream dentro del
            sitio, el reproductor de Twitch se carga en tu navegador y puede utilizar cookies
            según la política de privacidad de Twitch.
          </li>
          <li>
            <strong>Proveedores de alojamiento y base de datos:</strong> el sitio y su base de
            datos se alojan en servicios de terceros.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="8. Almacenamiento y protección">
        <p>
          La información de los participantes se guarda en una base de datos a la que solo
          accede el servidor del sitio. Las credenciales de acceso a servicios externos se
          mantienen en el servidor y no se exponen al navegador. Las funciones administrativas
          requieren autorización y la comunicación con el sitio se realiza mediante HTTPS.
        </p>
      </LegalSection>

      <LegalSection title="9. Conservación de los datos">
        <p>
          Actualmente no existe un proceso automático de eliminación. Los datos se conservan
          mientras la administración los mantenga para publicar los resultados y el historial de
          la competición, y pueden eliminarse antes a solicitud del participante (ver punto 10).
        </p>
      </LegalSection>

      <LegalSection title="10. Rectificación y eliminación">
        <p>
          Los participantes pueden solicitar la corrección de sus datos (por ejemplo, un alias o
          usuario de Twitch incorrecto) o su eliminación del sitio escribiendo a la
          administración por el canal indicado en la sección de contacto. Las solicitudes se
          gestionan manualmente.
        </p>
        <p>
          Los datos de juego provienen de Riot Games; su tratamiento dentro de League of Legends
          se rige por la política de privacidad de Riot Games.
        </p>
      </LegalSection>

      <LegalSection title="11. Cambios en esta política">
        <p>
          Esta política puede actualizarse si cambia la información que trata el sitio. La
          versión vigente es la publicada en esta página.
        </p>
      </LegalSection>

      <LegalSection title="12. Contacto">
        <ContactInfo />
      </LegalSection>
    </LegalPage>
  )
}
