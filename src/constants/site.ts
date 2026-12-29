/**
 * Información institucional del sitio (footer y páginas informativas).
 *
 * Ciclo 4 (RF-104/RF-108): el contacto es el formulario propio de /contacto. El envío se
 * configura en el servidor (CONTACT_* y RESEND_API_KEY, ver docs/CONFIGURACION_CONTACTO.md).
 */

export const SITE_NAME = "SoloGae"
export const SITE_DESCRIPTION = "Competición independiente de League of Legends."

/** Fecha de la última revisión de los textos legales (mostrar al usuario). */
export const LEGAL_LAST_UPDATED = "8 de diciembre de 2026"

/**
 * Aviso legal exigido por Riot Games (Developer Portal → General Policies → Core
 * Policies → "Legal boilerplate", revisado el 2026-12-08; página con fecha 29-may-2025). La versión
 * en inglés es la oficial y no debe alterarse; la traducción al español es solo informativa.
 * Riot exige que el aviso esté "readily visible": por eso el original NO se oculta ni se pliega.
 * Se muestra una sola vez, en el footer (componente RiotLegalNotice).
 */
export const RIOT_LEGAL_NOTICE_EN =
  `${SITE_NAME} isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.`

export const RIOT_LEGAL_NOTICE_ES =
  `${SITE_NAME} no cuenta con el respaldo de Riot Games y no refleja las opiniones ni los puntos de vista de Riot Games ni de ninguna persona oficialmente involucrada en la producción o gestión de las propiedades de Riot Games. Riot Games y todas las propiedades asociadas son marcas comerciales o marcas registradas de Riot Games, Inc.`

export interface ContactChannel {
  href: string
  label: string
  external: boolean
}

/**
 * @deprecated Ciclo 4: el canal de contacto público es /contacto. Se conserva (con sus pruebas)
 * solo por compatibilidad con la configuración anterior NEXT_PUBLIC_CONTACT_*; ya no se usa en la UI.
 *
 * Valida el canal de contacto configurado. Solo acepta `https:` o `mailto:` para no
 * renderizar esquemas peligrosos (p. ej. `javascript:`) en un enlace público.
 */
export function parseContactChannel(
  rawUrl: string | undefined,
  rawLabel: string | undefined,
): ContactChannel | null {
  const url = rawUrl?.trim()
  if (!url) return null

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "mailto:") return null

  const isMail = parsed.protocol === "mailto:"
  const label =
    rawLabel?.trim() || (isMail ? decodeURIComponent(parsed.pathname) : parsed.host)

  return { href: parsed.href, label, external: !isMail }
}

// Acceso literal a process.env.NEXT_PUBLIC_* para que Next.js lo incruste en el build.
export const CONTACT = parseContactChannel(
  process.env.NEXT_PUBLIC_CONTACT_URL,
  process.env.NEXT_PUBLIC_CONTACT_LABEL,
)

/** Rutas públicas institucionales (footer y enlaces cruzados entre páginas informativas). */
export const LEGAL_ROUTES = {
  rules: "/reglamento",
  terms: "/terminos-y-condiciones",
  privacy: "/politica-de-privacidad",
  /** RF-108: formulario de contacto independiente (antes llevaba a /terminos-y-condiciones#contacto). */
  contact: "/contacto",
} as const

/** Enlace al formulario con el motivo "Privacidad y datos personales" preseleccionado (RF-106). */
export const PRIVACY_CONTACT_HREF = `${LEGAL_ROUTES.contact}?motivo=privacidad`
