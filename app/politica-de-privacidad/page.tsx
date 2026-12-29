import type { Metadata } from "next"
import Link from "next/link"
import LegalPage, { LegalSection, type LegalTocItem } from "@/components/LegalPage"
import { LEGAL_ROUTES, PRIVACY_CONTACT_HREF } from "@/constants/site"

export const metadata: Metadata = {
  title: "Política de privacidad | SoloGae",
  description: "Qué datos trata SoloGae, para qué se usan, qué se publica y cómo ejercer tus derechos.",
}

// RF-106 / RF-128 (ciclo 5) — Política breve, redactada a partir de la implementación real y de las
// decisiones confirmadas por la organización:
// - Responsable: la persona natural que organiza SoloGae (sin publicar datos de identidad no entregados).
// - Inscripción con Google Forms; pagos por transferencia o PayPal (no se guardan en el sitio).
// - Datos de contacto privados; perfiles de retirados siguen visibles.
// - Mensajes de contacto: 12 meses desde que se resuelve la consulta. Meta interna de 5 días hábiles.
// - Base de datos: participants, rank_snapshots, match_participants (10 jugadores por partida, con
//   las estadísticas mínimas para el SoloGae Score),
//   participant_sanctions, prize_draws, participant_sync_status. Sin correos ni pagos.
// - Navegador: localStorage (favoritos, modo limpio de Multistream), sessionStorage (caché pública). Sin cookies propias.
// No afirma cumplimiento normativo (docs/PENDIENTES_LEGALES.md).

const TOC: readonly LegalTocItem[] = [
  { id: "responsable", title: "1. Responsable" },
  { id: "datos", title: "2. Datos que tratamos" },
  { id: "finalidades", title: "3. Para qué los usamos" },
  { id: "publico-privado", title: "4. Qué se publica" },
  { id: "terceros", title: "5. Proveedores" },
  { id: "conservacion", title: "6. Conservación y seguridad" },
  { id: "derechos", title: "7. Tus derechos" },
]

export default function PrivacyPage() {
  return (
    <LegalPage
      title="POLÍTICA DE"
      accent="PRIVACIDAD"
      description="Qué datos trata SoloGae, para qué se usan y cómo ejercer tus derechos."
      toc={TOC}
    >
      <LegalSection id="responsable" title="1. Responsable">
        <p>
          El responsable de los datos es la persona natural que organiza SoloGae. Puedes comunicarte con ella mediante el{" "}
          <Link href={PRIVACY_CONTACT_HREF}>formulario de contacto</Link>.
        </p>
      </LegalSection>

      <LegalSection id="datos" title="2. Datos que tratamos">
        <p>El sitio no tiene registro de usuarios ni inicio de sesión. Según tu relación con SoloGae, tratamos:</p>
        <ul>
          <li>
            <strong>Inscripción</strong> (formulario de Google Forms): los datos que pide el formulario, incluidos el Riot
            ID de la cuenta de competición y el de la cuenta principal.
          </li>
          <li>
            <strong>Pago</strong> (transferencia bancaria o PayPal): los datos del comprobante, que gestiona la
            organización fuera de este sitio.
          </li>
          <li>
            <strong>Participantes en el sitio:</strong> Riot ID, alias, servidor, canal de Twitch (opcional), estado en la
            competición, derecho a premios y registros de sanciones y sorteos.
          </li>
          <li>
            <strong>Datos de juego</strong> (API de Riot Games): PUUID, rango, LP, historial diario de rango y partidas de
            SoloQ del periodo.
          </li>
          <li>
            <strong>Otros jugadores de esas partidas</strong> (API de Riot Games): PUUID, Riot ID, campeón, equipo, rol,
            resultado, asesinatos, muertes, asistencias, súbditos y monstruos, daño a campeones y recibido, y puntaje de
            visión. No guardamos su rango ni su historial.
          </li>
          <li>
            <strong>Transmisiones</strong> (API de Twitch): estado en vivo, título e imagen del canal.
          </li>
          <li>
            <strong>Contacto:</strong> correo electrónico, motivo y mensaje de cada consulta.
          </li>
          <li>
            <strong>Navegación:</strong> dirección IP y datos técnicos de la conexión. El sitio no crea cookies propias
            ni usa analítica: solo guarda tus favoritos y tus preferencias de visualización en <code>localStorage</code> y datos públicos temporales en{" "}
            <code>sessionStorage</code>. El reproductor de Twitch puede usar sus propias cookies.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="finalidades" title="3. Para qué los usamos">
        <ul>
          <li>Administrar la competición: revisar inscripciones y cuentas, verificar pagos y aplicar el reglamento.</li>
          <li>Calcular el ranking y los premios, y publicar estadísticas y transmisiones.</li>
          <li>
            Calcular el SoloGae Score, una nota propia y orientativa del rendimiento de cada jugador en las partidas de los
            participantes. De los otros jugadores solo se muestra, dentro del detalle de esa partida, su nombre, campeón,
            asesinatos, muertes, asistencias, súbditos y monstruos, nota y posición, como comparación. La nota no es oficial de Riot ni influye en el ranking, los premios o las sanciones.
          </li>
          <li>Responder consultas.</li>
          <li>Prevenir abusos y mantener la seguridad del sitio.</li>
        </ul>
        <p>Los datos no se venden ni se usan con fines publicitarios.</p>
      </LegalSection>

      <LegalSection id="publico-privado" title="4. Qué se publica">
        <div className="sg-legal-table-wrap">
          <table className="sg-legal-table">
            <thead>
              <tr><th>Se puede publicar en el sitio</th><th>Nunca se publica</th></tr>
            </thead>
            <tbody>
              <tr><td>Alias y Riot ID</td><td>Correos y datos de contacto</td></tr>
              <tr><td>Servidor</td><td>Mensajes enviados por contacto</td></tr>
              <tr><td>Rango y LP</td><td>Credenciales y datos de pago</td></tr>
              <tr><td>Estadísticas y partidas del torneo, con la comparativa de los diez jugadores de cada partida</td><td>Detalle de sanciones</td></tr>
              <tr><td>Posición en las clasificaciones</td><td>Cuenta principal declarada</td></tr>
              <tr><td>Canal de Twitch y su estado en vivo</td><td>PUUID e identificadores internos</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Si un participante se retira o es descalificado, su perfil y su historial siguen visibles como parte de los
          resultados de la competición, identificado como no elegible para premios.
        </p>
      </LegalSection>

      <LegalSection id="terceros" title="5. Proveedores">
        <ul>
          <li>
            <strong>Riot Games:</strong> fuente de los datos del juego.{" "}
            <a href="https://www.riotgames.com/en/privacy-notice" target="_blank" rel="noopener noreferrer">Aviso de privacidad</a>.
          </li>
          <li>
            <strong>Twitch:</strong> estado de las transmisiones y reproductor embebido.{" "}
            <a href="https://www.twitch.tv/p/legal/privacy-notice/" target="_blank" rel="noopener noreferrer">Aviso de privacidad</a>.
          </li>
          <li>
            <strong>Vercel:</strong> alojamiento del sitio.{" "}
            <a href="https://vercel.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Política de privacidad</a>.
          </li>
          <li>
            <strong>Neon:</strong> base de datos de la competición.{" "}
            <a href="https://neon.com/privacy-policy" target="_blank" rel="noopener noreferrer">Política de privacidad</a>.
          </li>
          <li>
            <strong>Google Forms:</strong> formulario de inscripción.{" "}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Política de privacidad</a>.
          </li>
          <li>
            <strong>Resend</strong> (cuando se habilite el formulario de contacto): envío de las consultas por correo.{" "}
            <a href="https://resend.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">Política de privacidad</a>.
          </li>
          <li>
            <strong>PayPal:</strong> pago de participantes del extranjero.{" "}
            <a href="https://www.paypal.com/cl/legalhub/privacy-full" target="_blank" rel="noopener noreferrer">Política de privacidad</a>.
          </li>
        </ul>
        <p>Algunos de estos proveedores procesan datos fuera de Chile.</p>
      </LegalSection>

      <LegalSection id="conservacion" title="6. Conservación y seguridad">
        <ul>
          <li>
            Los datos de la competición se conservan mientras sean necesarios para publicar sus resultados e historial.
          </li>
          <li>
            Los mensajes de contacto no se guardan en la base de datos del sitio: llegan al correo de la organización y
            se conservan hasta <strong>12 meses</strong> después de resolver la consulta.
          </li>
          <li>La dirección IP usada para limitar solicitudes se mantiene solo en memoria y por pocos minutos.</li>
          <li>
            Aplicamos medidas razonables: HTTPS, credenciales solo en el servidor, acceso restringido a las funciones
            administrativas y límites de uso contra abusos.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="derechos" title="7. Tus derechos">
        <p>
          Puedes solicitar el acceso, la rectificación, la supresión, la oposición, la portabilidad o el bloqueo de tus
          datos personales, según la Ley 19.628 y sus modificaciones (Ley 21.719).
        </p>
        <p>
          Envía tu solicitud mediante el <Link href={PRIVACY_CONTACT_HREF}>formulario de contacto</Link>, con el motivo
          «Privacidad y datos personales». Procuramos responder en un plazo de <strong>5 días hábiles</strong>, sin
          superar en ningún caso el plazo legal. Los datos de juego provienen de Riot Games y su tratamiento dentro de
          League of Legends se rige por la política de Riot.
        </p>
        <p>
          Esta política se actualizará si cambian los datos que trata el sitio. Las reglas de la competición están en el{" "}
          <Link href={LEGAL_ROUTES.rules}>reglamento</Link> y las condiciones de uso en los{" "}
          <Link href={LEGAL_ROUTES.terms}>términos y condiciones</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
