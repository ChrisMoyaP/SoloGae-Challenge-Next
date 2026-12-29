/**
 * Servidores (plataformas) de League of Legends y su enrutamiento en la API de Riot.
 *
 * Referencia: https://developer.riotgames.com/docs/lol#routing-values
 * - Platform routing (league-v4, spectator-v5, summoner-v4): `<platform>.api.riotgames.com`.
 * - Regional routing match-v5: AMERICAS, EUROPE, ASIA, SEA.
 * - Regional routing account-v1: solo AMERICAS, EUROPE o ASIA (las cuentas son globales;
 *   se usa el clúster más cercano). SEA no atiende account-v1, por eso usa ASIA.
 *
 * El identificador guardado en base de datos es el código de plataforma (p. ej. "LA2").
 * Los participantes anteriores a la edición multirregión no tienen región: se asume LA2.
 */

export type RegionalRoute = "americas" | "europe" | "asia" | "sea"

export interface PlatformInfo {
  /** Código de plataforma de Riot (minúsculas en el host). */
  id: PlatformId
  /** Abreviatura habitual en la comunidad. */
  label: string
  /** Nombre descriptivo en español. */
  name: string
  matchRoute: RegionalRoute
  accountRoute: Exclude<RegionalRoute, "sea">
}

export const PLATFORM_IDS = [
  "LA2", "LA1", "NA1", "BR1",
  "EUW1", "EUN1", "TR1", "RU", "ME1",
  "KR", "JP1",
  "OC1", "SG2", "TW2", "VN2",
] as const

export type PlatformId = (typeof PLATFORM_IDS)[number]

/** Plataforma asumida para participantes sin región registrada (edición LAS original). */
export const DEFAULT_PLATFORM: PlatformId = "LA2"

export const PLATFORMS: Record<PlatformId, PlatformInfo> = {
  LA2: { id: "LA2", label: "LAS", name: "Latinoamérica Sur", matchRoute: "americas", accountRoute: "americas" },
  LA1: { id: "LA1", label: "LAN", name: "Latinoamérica Norte", matchRoute: "americas", accountRoute: "americas" },
  NA1: { id: "NA1", label: "NA", name: "Norteamérica", matchRoute: "americas", accountRoute: "americas" },
  BR1: { id: "BR1", label: "BR", name: "Brasil", matchRoute: "americas", accountRoute: "americas" },
  EUW1: { id: "EUW1", label: "EUW", name: "Europa Oeste", matchRoute: "europe", accountRoute: "europe" },
  EUN1: { id: "EUN1", label: "EUNE", name: "Europa Nórdica y Este", matchRoute: "europe", accountRoute: "europe" },
  TR1: { id: "TR1", label: "TR", name: "Turquía", matchRoute: "europe", accountRoute: "europe" },
  RU: { id: "RU", label: "RU", name: "Rusia", matchRoute: "europe", accountRoute: "europe" },
  ME1: { id: "ME1", label: "ME", name: "Medio Oriente", matchRoute: "europe", accountRoute: "europe" },
  KR: { id: "KR", label: "KR", name: "Corea", matchRoute: "asia", accountRoute: "asia" },
  JP1: { id: "JP1", label: "JP", name: "Japón", matchRoute: "asia", accountRoute: "asia" },
  OC1: { id: "OC1", label: "OCE", name: "Oceanía", matchRoute: "sea", accountRoute: "asia" },
  SG2: { id: "SG2", label: "SEA", name: "Sudeste Asiático", matchRoute: "sea", accountRoute: "asia" },
  TW2: { id: "TW2", label: "TW", name: "Taiwán", matchRoute: "sea", accountRoute: "asia" },
  VN2: { id: "VN2", label: "VN", name: "Vietnam", matchRoute: "sea", accountRoute: "asia" },
}

/** Alias aceptados al importar (abreviaturas comunes → plataforma). */
const ALIASES: Record<string, PlatformId> = {
  LAS: "LA2", LAN: "LA1", NA: "NA1", BR: "BR1",
  EUW: "EUW1", EUNE: "EUN1", EUN: "EUN1", TR: "TR1", ME: "ME1",
  JP: "JP1", OCE: "OC1", OC: "OC1", SEA: "SG2", SG: "SG2", TW: "TW2", VN: "VN2",
}

export function isPlatformId(value: unknown): value is PlatformId {
  return typeof value === "string" && (PLATFORM_IDS as readonly string[]).includes(value)
}

/** Normaliza "las", "LA2", " euw " → código de plataforma; null si no es válido. */
export function parsePlatform(value: string | null | undefined): PlatformId | null {
  const v = value?.trim().toUpperCase()
  if (!v) return null
  if (isPlatformId(v)) return v
  return ALIASES[v] ?? null
}

/** Plataforma de un participante: valor guardado válido o, si falta/es inválido, LA2. */
export function resolvePlatform(value: string | null | undefined): PlatformId {
  return parsePlatform(value) ?? DEFAULT_PLATFORM
}

export function platformHost(platform: PlatformId): string {
  return `https://${platform.toLowerCase()}.api.riotgames.com`
}

export function matchRouteHost(platform: PlatformId): string {
  return `https://${PLATFORMS[platform].matchRoute}.api.riotgames.com`
}

export function accountRouteHost(platform: PlatformId): string {
  return `https://${PLATFORMS[platform].accountRoute}.api.riotgames.com`
}

/** Plataforma a partir del prefijo de un matchId ("EUW1_123" → EUW1); null si no se reconoce. */
export function platformFromMatchId(matchId: string): PlatformId | null {
  const prefix = matchId.split("_")[0]?.toUpperCase()
  return isPlatformId(prefix) ? prefix : null
}

/** Host regional para pedir el detalle de una partida (deriva del matchId, con respaldo). */
export function matchHostForMatchId(matchId: string, fallback: PlatformId = DEFAULT_PLATFORM): string {
  return matchRouteHost(platformFromMatchId(matchId) ?? fallback)
}

export function platformLabel(platform: string | null | undefined): string {
  return PLATFORMS[resolvePlatform(platform)].label
}
