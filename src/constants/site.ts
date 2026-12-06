/**
 * Información institucional del sitio (footer y páginas legales).
 *
 * El canal de contacto NO está definido todavía: se configura con variables
 * NEXT_PUBLIC_* (ver .env.example) y requiere un nuevo build para aplicarse.
 * Mientras no exista, las páginas muestran que el canal está pendiente de publicación.
 */

export const SITE_NAME = "SoloGae"
export const SITE_DESCRIPTION = "Competición independiente de League of Legends."

/** Fecha de la última revisión de los textos legales (mostrar al usuario). */
export const LEGAL_LAST_UPDATED = "5 de diciembre de 2026"

/**
 * Aviso legal exigido por Riot Games (Developer Portal → General Policies → Core
 * Policies → "Legal boilerplate"). La versión en inglés es la oficial y no debe
 * alterarse; la traducción al español es solo informativa.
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

/** Rutas públicas institucionales (solo accesibles desde el footer). */
export const LEGAL_ROUTES = {
  rules: "/reglamento",
  terms: "/terminos-y-condiciones",
  privacy: "/politica-de-privacidad",
  /** Sección de contacto dentro de los términos (fallback si no hay canal configurado). */
  contact: "/terminos-y-condiciones#contacto",
} as const
