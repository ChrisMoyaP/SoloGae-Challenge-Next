import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { LegalPending, LegalSection, type LegalTocItem } from "@/components/LegalPage"
import { LEGAL_ROUTES, PRIVACY_CONTACT_HREF } from "@/constants/site"

export const metadata: Metadata = {
  title: "Política de privacidad | SoloGae",
  description: "Qué datos trata SoloGae, para qué se usan, qué se publica y cómo ejercer tus derechos.",
}

// RF-106 — Redactada a partir de la implementación real (auditoría del ciclo 4):
// - Base de datos: participants (Riot ID, alias, Twitch, PUUID, región, estado), rank_snapshots,
//   match_participants (incluye los 10 jugadores de cada partida), participant_sanctions,
//   prize_draws, participant_sync_status. No hay correos, pagos ni cuentas principales en la base.
// - Contacto (RF-104): el mensaje se reenvía por correo (Resend) y NO se guarda en la base.
// - Navegador: localStorage (favoritos), sessionStorage (caché de datos públicos). Sin cookies
//   propias ni analítica. Reproductor de Twitch embebido (cookies de Twitch).
// No afirma cumplimiento normativo: sujeta a revisión jurídica (docs/PENDIENTES_LEGALES.md).

const TOC: readonly LegalTocItem[] = [
  { id: "responsable", title: "1. Responsable del tratamiento" },
  { id: "datos", title: "2. Datos que tratamos" },
  { id: "finalidades", title: "3. Finalidades y bases de licitud" },
  { id: "publico-privado", title: "4. Información pública y privada" },
  { id: "terceros", title: "5. Servicios de terceros" },
  { id: "navegador", title: "6. Cookies y almacenamiento local" },
  { id: "conservacion", title: "7. Conservación" },
  { id: "seguridad", title: "8. Seguridad" },
  { id: "derechos", title: "9. Tus derechos" },
  { id: "actualizaciones", title: "10. Actualizaciones" },
]

export default function PrivacyPage() {
  return (
    <LegalPage
      title="POLÍTICA DE"
      accent="PRIVACIDAD"
      description="Qué datos trata SoloGae, para qué se usan y cómo ejercer tus derechos."
      toc={TOC}
    >
      <LegalSection id="responsable" title="1. Responsable del tratamiento">
        <p>
          La organización de SoloGae es responsable de los datos que se tratan en este sitio. Puedes comunicarte con ella
          mediante el <Link href={PRIVACY_CONTACT_HREF}>formulario de contacto</Link>.
        </p>
        <LegalPending>
          Pendiente de publicación: nombre o razón social del responsable, su identificación y un correo o domicilio
          de contacto para temas de privacidad.
        </LegalPending>
      </LegalSection>

      <LegalSection id="datos" title="2. Datos que tratamos">
        <p>El sitio no tiene registro de usuarios ni inicio de sesión. Según tu relación con SoloGae, tratamos:</p>
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Datos</th><th>Origen</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>Riot ID, alias, servidor y canal de Twitch (opcional) de cada participante</td>
                <td>Entregados por el participante al inscribirse</td>
              </tr>
              <tr>
                <td>Estado en la competición (activo, retirado, suspendido o descalificado) y derecho a premios</td>
                <td>Organización</td>
              </tr>
              <tr>
                <td>Registros de sanciones y sorteos</td>
                <td>Organización</td>
              </tr>
              <tr>
                <td>PUUID (identificador técnico de la cuenta de Riot)</td>
                <td>API de Riot Games</td>
              </tr>
              <tr>
                <td>Rango, LP, historial diario de rango y partidas de SoloQ del periodo: campeón, resultado, KDA, duración, posición, objetos y estadísticas derivadas</td>
                <td>API de Riot Games</td>
              </tr>
              <tr>
                <td>Nombre de Riot ID, campeón y equipo de los otros jugadores de cada partida, incluidos quienes no participan en SoloGae</td>
                <td>API de Riot Games</td>
              </tr>
              <tr>
                <td>Estado de transmisión en vivo, título e imagen de perfil del canal de Twitch</td>
                <td>API de Twitch</td>
              </tr>
              <tr>
                <td>Correo electrónico, motivo y mensaje de una consulta</td>
                <td>Formulario de contacto</td>
              </tr>
              <tr>
                <td>Dirección IP y datos técnicos de la conexión</td>
                <td>Tu navegador, al usar el sitio</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          La cuenta principal y los datos de pago que la organización pueda solicitar durante la inscripción no se
          guardan en este sitio.
        </p>
        <LegalPending>
          Si la inscripción se realiza mediante un formulario externo, aquí se indicará qué datos recoge, qué servicio
          se utiliza y cuánto tiempo se conservan.
        </LegalPending>
      </LegalSection>

      <LegalSection id="finalidades" title="3. Finalidades y bases de licitud">
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Finalidad</th><th>Datos</th><th>Base de licitud propuesta</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>Administrar la competición y verificar requisitos</td>
                <td>Datos de inscripción, estado, sanciones</td>
                <td>Ejecución de la relación con el participante</td>
              </tr>
              <tr>
                <td>Calcular el ranking y los premios, y mostrar estadísticas</td>
                <td>Datos de Riot de los participantes</td>
                <td>Ejecución de la relación con el participante</td>
              </tr>
              <tr>
                <td>Mostrar la composición de las partidas</td>
                <td>Datos de otros jugadores de la partida</td>
                <td>Interés legítimo (pendiente de evaluación)</td>
              </tr>
              <tr>
                <td>Mostrar transmisiones</td>
                <td>Canal de Twitch</td>
                <td>Consentimiento del participante al entregarlo</td>
              </tr>
              <tr>
                <td>Responder consultas</td>
                <td>Correo, motivo y mensaje</td>
                <td>Solicitud de quien escribe</td>
              </tr>
              <tr>
                <td>Prevenir abusos y mantener la seguridad</td>
                <td>IP y datos técnicos</td>
                <td>Interés legítimo</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>Los datos no se venden ni se usan con fines publicitarios.</p>
        <LegalPending>
          Las bases de licitud indicadas son una propuesta y deben ser validadas jurídicamente conforme a la Ley 19.628 y
          sus modificaciones (Ley 21.719).
        </LegalPending>
      </LegalSection>

      <LegalSection id="publico-privado" title="4. Información pública y privada">
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Se puede publicar en el sitio</th><th>Nunca se publica</th></tr>
            </thead>
            <tbody>
              <tr><td>Alias y Riot ID</td><td>Correos electrónicos</td></tr>
              <tr><td>Servidor</td><td>Mensajes enviados por contacto</td></tr>
              <tr><td>Rango y LP</td><td>Credenciales</td></tr>
              <tr><td>Estadísticas y partidas del torneo</td><td>Detalle de sanciones</td></tr>
              <tr><td>Posición en las clasificaciones</td><td>Información financiera individual</td></tr>
              <tr><td>Canal de Twitch y su estado en vivo</td><td>PUUID e identificadores internos</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Si un participante se retira o es descalificado, su historial puede seguir visible como parte de los
          resultados de la competición, identificado como no elegible para premios.
        </p>
      </LegalSection>

      <LegalSection id="terceros" title="5. Servicios de terceros">
        <ul>
          <li>
            <strong>Riot Games:</strong> fuente de los datos del juego. Las imágenes de campeones e ítems se cargan desde
            sus servidores (Data Dragon y Community Dragon).{" "}
            <a href="https://www.riotgames.com/en/privacy-notice" target="_blank" rel="noopener noreferrer">Aviso de privacidad de Riot Games</a>.
          </li>
          <li>
            <strong>Twitch:</strong> estado de las transmisiones y reproductor embebido.{" "}
            <a href="https://www.twitch.tv/p/legal/privacy-notice/" target="_blank" rel="noopener noreferrer">Aviso de privacidad de Twitch</a>.
          </li>
          <li>
            <strong>Vercel:</strong> alojamiento del sitio; puede registrar datos técnicos de acceso.{" "}
            <a href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Política de privacidad de Vercel</a>.
          </li>
          <li>
            <strong>Neon:</strong> base de datos de la competición.{" "}
            <a href="https://neon.com/privacy-policy" target="_blank" rel="noopener noreferrer">Política de privacidad de Neon</a>.
          </li>
          <li>
            <strong>Resend</strong> (cuando se habilite el formulario de contacto): envío de las consultas por correo a
            la organización.{" "}
            <a href="https://resend.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Política de privacidad de Resend</a>.
          </li>
        </ul>
        <p>
          Estos proveedores pueden procesar datos fuera de Chile, por lo que existe una transferencia internacional de
          datos.
        </p>
        <LegalPending>
          Las garantías aplicables a las transferencias internacionales están pendientes de revisión jurídica.
        </LegalPending>
      </LegalSection>

      <LegalSection id="navegador" title="6. Cookies y almacenamiento local">
        <ul>
          <li>El sitio no crea cookies propias ni usa herramientas de analítica o publicidad.</li>
          <li>
            <strong>localStorage:</strong> guarda en tu navegador los jugadores que marcas como favoritos. No se envía al
            sitio.
          </li>
          <li>
            <strong>sessionStorage:</strong> guarda temporalmente datos públicos del ranking para evitar consultas
            repetidas. Se borra al cerrar la pestaña.
          </li>
          <li>
            <strong>Reproductor de Twitch:</strong> al ver una transmisión dentro del sitio, Twitch puede usar sus propias
            cookies según su política.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="conservacion" title="7. Conservación">
        <ul>
          <li>
            Los datos de la competición se conservan mientras sean necesarios para publicar sus resultados e historial.
          </li>
          <li>
            Los mensajes de contacto no se guardan en la base de datos del sitio: llegan al correo de la organización y
            se conservan allí mientras sean necesarios para responder.
          </li>
          <li>La dirección IP usada para limitar solicitudes se mantiene solo en memoria y por pocos minutos.</li>
        </ul>
        <LegalPending>
          Los plazos concretos de conservación, incluidos los datos de otros jugadores de cada partida, están pendientes
          de definición por la organización.
        </LegalPending>
      </LegalSection>

      <LegalSection id="seguridad" title="8. Seguridad">
        <p>
          Aplicamos medidas razonables para proteger los datos: comunicación cifrada (HTTPS), credenciales guardadas solo
          en el servidor, acceso restringido a las funciones administrativas y límites de uso contra abusos. Ningún
          sistema es completamente seguro, pero revisamos y mejoramos estas medidas.
        </p>
      </LegalSection>

      <LegalSection id="derechos" title="9. Tus derechos">
        <p>Puedes solicitar, respecto de tus datos personales:</p>
        <ul className="sg-legal-columns">
          <li><strong>Acceso:</strong> saber qué datos tratamos.</li>
          <li><strong>Rectificación:</strong> corregir datos inexactos.</li>
          <li><strong>Supresión:</strong> eliminar tus datos.</li>
          <li><strong>Oposición:</strong> oponerte a un tratamiento.</li>
          <li><strong>Portabilidad:</strong> recibir tus datos en un formato estructurado.</li>
          <li><strong>Bloqueo:</strong> suspender temporalmente un tratamiento, cuando corresponda.</li>
        </ul>
        <p>
          Envía tu solicitud mediante el <Link href={PRIVACY_CONTACT_HREF}>formulario de contacto</Link>, con el motivo
          «Privacidad y datos personales». Los datos de juego provienen de Riot Games; su tratamiento dentro de League of
          Legends se rige por la política de Riot.
        </p>
      </LegalSection>

      <LegalSection id="actualizaciones" title="10. Actualizaciones">
        <p>
          Esta política se actualizará si cambian los datos que trata el sitio. La versión vigente es la publicada en esta
          página. Las reglas de la competición están en el <Link href={LEGAL_ROUTES.rules}>reglamento</Link> y las
          condiciones de uso en los <Link href={LEGAL_ROUTES.terms}>términos y condiciones</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
