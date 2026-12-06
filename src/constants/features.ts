/**
 * Flags de visibilidad de la UI pública (SoloGae 2).
 *
 * Punto único para ocultar/reactivar secciones sin borrar código. Solo afectan
 * a la presentación: no tocan APIs, base de datos, snapshots ni ingesta.
 */
export const FEATURES = {
  /** Página de Torneos (`/live`): enlaces de navegación y acceso directo a la ruta. */
  tournamentsPage: false,
  /** Contenido del banner principal de Inicio (el contenedor se mantiene). */
  homeHeroContent: false,
  /** Transmisiones de Twitch en el banner vacío de Inicio (RF-73/RF-74). */
  homeStreams: true,
  /** Textos decorativos del costado derecho de los banners (.sg-hero-motto). */
  bannerMotto: false,
} as const

/** Ruta pública de la sección Torneos. */
export const TOURNAMENTS_PATH = "/live"
