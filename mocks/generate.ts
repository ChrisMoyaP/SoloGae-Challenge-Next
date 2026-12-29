/**
 * RF-85 — Generador reproducible de datos FICTICIOS para el modo simulación.
 *
 *   pnpm mock:generate                     # semilla por defecto
 *   pnpm mock:generate -- --seed=12345     # otra semilla
 *   pnpm mock:generate -- --scale=1.5      # ~50 % más partidas (los casos de umbral se mantienen)
 *   pnpm mock:generate -- --start=2027-01-15 --days=31
 *
 * Ningún nombre, Riot ID, PUUID ni canal corresponde a una persona real. No consulta la red.
 * Los casos especiales (umbrales, empates, rachas, remakes, medianoche, recuperación tardía…)
 * se construyen de forma intencional; el azar solo rellena el resto.
 *
 * Se ejecuta con el soporte nativo de TypeScript de Node (≥ 22.18): por eso solo importa
 * tipos del proyecto (se eliminan al ejecutar) y módulos de Node.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import type {
  CompetitionStatus, MockDataset, MockDraw, MockEvent, MockMatchRow, MockParticipant,
  MockRank, MockRosterEntry, MockSanction, MockSnapshot, MockStream,
} from "./types"

// ─────────────────────────────── Configuración ───────────────────────────────

export interface GeneratorConfig {
  seed: number
  /** Fecha del día 1 (hora de Chile, UTC−3 en enero/febrero); el torneo empieza y termina a las EVENT_HOUR. */
  startDate: string
  /** Fechas de calendario que toca el torneo (la primera y la última, parciales). */
  days: number
  /** Multiplica las partidas de los perfiles "libres" (no altera los casos exactos 99/100/101). */
  scale: number
}

export const DEFAULT_CONFIG: GeneratorConfig = {
  seed: 20270115,
  startDate: "2027-01-15",
  days: 31,
  scale: 1,
}

const DAY_MS = 86_400_000
const MIN_MS = 60_000
const EVENT_HOUR = 21
const CHILE_OFFSET = "-03:00"

// ─────────────────────────────── Azar reproducible ───────────────────────────────

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

class Rng {
  private next: () => number
  constructor(seed: number) {
    this.next = mulberry32(seed)
  }
  float() {
    return this.next()
  }
  int(min: number, max: number) {
    return min + Math.floor(this.next() * (max - min + 1))
  }
  chance(p: number) {
    return this.next() < p
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)]
  }
  /** Aproximación normal (suma de uniformes), recortada a ≥ 0. */
  around(mean: number, spread: number) {
    const u = (this.next() + this.next() + this.next()) / 3 - 0.5
    return Math.max(0, Math.round(mean + u * 2 * spread))
  }
  hex(n: number) {
    let s = ""
    for (let i = 0; i < n; i++) s += Math.floor(this.next() * 16).toString(16)
    return s
  }
}

// ─────────────────────────────── Catálogos ───────────────────────────────

const ROLE_POOLS: Record<string, string[]> = {
  TOP: ["Darius", "Garen", "Fiora", "Camille", "Jax", "Riven", "Irelia", "Malphite", "Ornn", "Sett", "Aatrox", "Renekton", "Shen", "Mordekaiser"],
  JUNGLE: ["LeeSin", "Vi", "Elise", "Graves", "Kindred", "Khazix", "Rengar", "Hecarim", "Sejuani", "Amumu", "Warwick", "Nidalee", "Viego"],
  MIDDLE: ["Ahri", "Zed", "Yasuo", "Orianna", "Syndra", "Viktor", "Katarina", "Akali", "Fizz", "Diana", "Annie", "Veigar", "Malzahar", "Galio", "TwistedFate", "Lux"],
  BOTTOM: ["Jinx", "Caitlyn", "Ezreal", "Kaisa", "Vayne", "Jhin", "MissFortune", "Ashe", "Sivir", "Draven", "Lucian", "Xayah", "Varus"],
  UTILITY: ["Thresh", "Nautilus", "Leona", "Morgana", "Lulu", "Janna", "Nami", "Soraka", "Blitzcrank", "Pyke", "Rakan", "Braum", "Alistar", "Senna", "Karma", "Seraphine"],
}
const ROLES = Object.keys(ROLE_POOLS)
const ALL_CHAMPIONS = ROLES.flatMap((r) => ROLE_POOLS[r])
const ITEMS = [3031, 3078, 3089, 3153, 3006, 3047, 3020, 3111, 3157, 3135, 3165, 3071, 6672, 6673, 3742, 3065, 3068, 3190, 3107, 3504, 2065, 3050, 6653, 4645, 3100, 3115, 3087, 3046, 3036, 3033, 3110, 3143]
const TRINKETS = [3340, 3363, 3364]
const KEYSTONES = [8005, 8008, 8021, 8010, 8112, 8128, 9923, 8214, 8229, 8230, 8437, 8439, 8465, 8351, 8360]
const NAME_A = ["Niebla", "Trueno", "Cometa", "Faro", "Brasa", "Glaciar", "Eclipse", "Bruma", "Sauce", "Coral", "Ámbar", "Volcán", "Lince", "Cuervo", "Halcón", "Zafiro", "Ónix", "Marea", "Nube", "Roble"]
const NAME_B = ["Veloz", "Callado", "Errante", "Sereno", "Feroz", "Lejano", "Astuto", "Nocturno", "Dorado", "Gris", "Rojo", "Austral", "Boreal", "Salvaje", "Tenaz"]

const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"]
const DIVS = ["IV", "III", "II", "I"]

// ─────────────────────────────── Perfiles (20 participantes) ───────────────────────────────

interface Profile {
  key: string
  alias: string
  gameName: string
  region: string
  start: MockRank | null
  twitch: string | null
  status: CompetitionStatus
  prizeEligible: boolean
  role: string
  main: string | null
  mainShare: number
  /** Partidas totales (incluye remakes). `exact` = no se escala. */
  total: number
  exact?: boolean
  remakes: number
  winRate: number
  kda: { k: number; d: number; a: number }
  perfectRate: number
  /** Racha máxima permitida fuera de los bloques diseñados. */
  streakCap: number
  hours: [number, number]
  scenario: string
  /** Plan diario: devuelve [mín, máx] de partidas del día (0-index). */
  plan?: (day: number, days: number) => [number, number]
  lightDays?: number
  lastDay?: number
}

const r = (tier: string, rank: string, lp: number): MockRank => ({ tier, rank, lp })

function profiles(): Profile[] {
  return [
    { key: "p01", alias: "Aurora Boreal", gameName: "AuroraBoreal", region: "KR", start: r("CHALLENGER", "I", 820), twitch: "sim_auroraboreal", status: "active", prizeEligible: true, role: "MIDDLE", main: "Ahri", mainShare: 0.72, total: 400, remakes: 2, winRate: 0.6, kda: { k: 8, d: 3.6, a: 6 }, perfectRate: 0.05, streakCap: 12, hours: [13, 16], scenario: "Más de 200 partidas (400); campeón principal Ahri: líder de Especialista; racha > 10.", lightDays: 4 },
    { key: "p02", alias: "Kraken Azul", gameName: "KrakenAzul", region: "EUW1", start: r("GRANDMASTER", "I", 540), twitch: null, status: "active", prizeEligible: true, role: "UTILITY", main: "Thresh", mainShare: 0.45, total: 290, remakes: 0, winRate: 0.55, kda: { k: 3, d: 1.8, a: 13 }, perfectRate: 0.14, streakCap: 9, hours: [17, 19], scenario: "Gemelo de KDA A: mismo K/D/A partida a partida que Kraken Rojo. Lidera Mejor KDA; con el escenario 'Empate en Mejor KDA' empatan exactamente.", lightDays: 4 },
    { key: "p03", alias: "Kraken Rojo", gameName: "KrakenRojo", region: "EUW1", start: r("GRANDMASTER", "I", 470), twitch: null, status: "active", prizeEligible: true, role: "UTILITY", main: "Nautilus", mainShare: 0.45, total: 290, remakes: 0, winRate: 0.52, kda: { k: 3, d: 1.8, a: 13 }, perfectRate: 0.14, streakCap: 9, hours: [18, 20], scenario: "Gemelo de KDA B: una muerte extra rompe el empate (desaparece con 'Empate en Mejor KDA'). Mismas partidas perfectas.", lightDays: 4 },
    { key: "p04", alias: "Racha Dorada", gameName: "RachaDorada", region: "LA2", start: r("MASTER", "I", 210), twitch: "sim_rachadorada", status: "active", prizeEligible: true, role: "JUNGLE", main: "LeeSin", mainShare: 0.4, total: 260, remakes: 0, winRate: 0.55, kda: { k: 7, d: 4.5, a: 7 }, perfectRate: 0.04, streakCap: 8, hours: [15, 18], scenario: "Gemela de racha C: mejor racha 14 y segunda 9. Líder de Mejor Racha.", lightDays: 4 },
    { key: "p05", alias: "Racha Plateada", gameName: "RachaPlateada", region: "LA2", start: r("DIAMOND", "I", 60), twitch: null, status: "active", prizeEligible: true, role: "JUNGLE", main: "Viego", mainShare: 0.4, total: 255, remakes: 0, winRate: 0.53, kda: { k: 6.5, d: 4.6, a: 7.5 }, perfectRate: 0.04, streakCap: 8, hours: [16, 19], scenario: "Gemela de racha D: copia exacta de las rachas de C, pero la partida 14 de su mejor racha es derrota (13). Con 'Empate en Mejor Racha' empata en mejor, segunda y KDA de racha.", lightDays: 4 },
    { key: "p06", alias: "Constante Eterno", gameName: "ConstanteEterno", region: "LA1", start: r("EMERALD", "II", 40), twitch: "sim_constante", status: "active", prizeEligible: true, role: "TOP", main: "Ornn", mainShare: 0.35, total: 220, remakes: 0, winRate: 0.51, kda: { k: 5, d: 5, a: 6 }, perfectRate: 0.03, streakCap: 8, hours: [10, 13], scenario: "El Constante: al menos 3 partidas válidas los 31 días.", plan: () => [3, 10] },
    { key: "p07", alias: "Constante Fiel", gameName: "ConstanteFiel", region: "LA1", start: r("EMERALD", "III", 75), twitch: null, status: "active", prizeEligible: true, role: "BOTTOM", main: "Jhin", mainShare: 0.35, total: 210, remakes: 0, winRate: 0.5, kda: { k: 6, d: 5, a: 6 }, perfectRate: 0.03, streakCap: 8, hours: [11, 14], scenario: "El Constante: 30 días cumplidos (el día 18 solo 2 partidas). 'Empate en El Constante' agrega la tercera ese día.", plan: (d) => (d === 17 ? [2, 2] : [3, 10]) },
    { key: "p08", alias: "Dúo Sur A", gameName: "DuoSurA", region: "LA2", start: r("PLATINUM", "I", 40), twitch: "sim_duosur", status: "active", prizeEligible: true, role: "BOTTOM", main: "Caitlyn", mainShare: 0.5, total: 190, remakes: 0, winRate: 0.53, kda: { k: 6, d: 5, a: 7 }, perfectRate: 0.03, streakCap: 8, hours: [19, 21], scenario: "Juega en dúo con Dúo Sur B: mismas partidas y resultados → empate en rango y LP; mismas victorias con su campeón principal.", lightDays: 4 },
    { key: "p09", alias: "Dúo Sur B", gameName: "DuoSurB", region: "LA2", start: r("PLATINUM", "I", 40), twitch: null, status: "active", prizeEligible: true, role: "UTILITY", main: "Lulu", mainShare: 0.5, total: 190, remakes: 0, winRate: 0.53, kda: { k: 2, d: 4, a: 13 }, perfectRate: 0.06, streakCap: 8, hours: [19, 21], scenario: "Pareja de dúo (ver Dúo Sur A)." },
    { key: "p10", alias: "Umbral 99", gameName: "Umbral99", region: "NA1", start: r("GOLD", "I", 55), twitch: null, status: "active", prizeEligible: true, role: "MIDDLE", main: "Syndra", mainShare: 0.4, total: 99, exact: true, remakes: 0, winRate: 0.5, kda: { k: 6, d: 4, a: 7 }, perfectRate: 0.04, streakCap: 8, hours: [20, 22], scenario: "Exactamente 99 partidas válidas: no opta a Mejor KDA (mínimo 100). Duelos contra Umbral 100.", lightDays: 6 },
    { key: "p11", alias: "Umbral 100", gameName: "Umbral100", region: "NA1", start: r("GOLD", "II", 30), twitch: null, status: "active", prizeEligible: true, role: "TOP", main: "Camille", mainShare: 0.4, total: 100, exact: true, remakes: 0, winRate: 0.5, kda: { k: 5, d: 4, a: 6 }, perfectRate: 0.04, streakCap: 8, hours: [20, 22], scenario: "Exactamente 100 partidas válidas: desde el ciclo 6 ya opta a Mejor KDA (mínimo 100).", lightDays: 6 },
    { key: "p12", alias: "Umbral 101", gameName: "Umbral101", region: "NA1", start: r("GOLD", "III", 70), twitch: null, status: "active", prizeEligible: true, role: "JUNGLE", main: "Hecarim", mainShare: 0.4, total: 101, exact: true, remakes: 0, winRate: 0.5, kda: { k: 6, d: 4, a: 8 }, perfectRate: 0.05, streakCap: 8, hours: [21, 23], scenario: "Exactamente 101 partidas válidas: opta a Mejor KDA.", lightDays: 6 },
    { key: "p13", alias: "Hierro Nocturno", gameName: "HierroNocturno", region: "BR1", start: r("IRON", "II", 30), twitch: null, status: "active", prizeEligible: true, role: "TOP", main: "Garen", mainShare: 0.3, total: 230, remakes: 8, winRate: 0.42, kda: { k: 4, d: 7.5, a: 4 }, perfectRate: 0.01, streakCap: 7, hours: [22, 23], scenario: "Partidas cerca de medianoche, 8 remakes, partidas 0/0/0 válidas y partidas de los días 10–12 recuperadas tardíamente (día 13). Último del ranking.", lightDays: 4 },
    { key: "p14", alias: "Bronce Tenaz", gameName: "BronceTenaz", region: "BR1", start: r("BRONZE", "I", 50), twitch: "sim_broncetenaz", status: "active", prizeEligible: true, role: "UTILITY", main: "Leona", mainShare: 0.3, total: 310, remakes: 3, winRate: 0.47, kda: { k: 3, d: 6, a: 10 }, perfectRate: 0.02, streakCap: 8, hours: [9, 12], scenario: "Más de 300 partidas; actividad alta en la parte baja del ranking.", lightDays: 4 },
    { key: "p15", alias: "Plata Sin Semana", gameName: "PlataSinSemana", region: "EUW1", start: r("SILVER", "II", 45), twitch: null, status: "active", prizeEligible: true, role: "MIDDLE", main: "Annie", mainShare: 0.3, total: 200, remakes: 0, winRate: 0.49, kda: { k: 6, d: 5.5, a: 6 }, perfectRate: 0.02, streakCap: 8, hours: [18, 21], scenario: "Más de 100 partidas pero solo 4 en los últimos 7 días (estadística de actividad).", plan: (d, days) => (d >= days - 7 ? (d % 2 === 0 ? [1, 1] : [0, 0]) : d % 9 === 4 ? [0, 2] : [1, 14]) },
    { key: "p16", alias: "Suspendido Temporal", gameName: "SuspendidoTemporal", region: "LA1", start: r("DIAMOND", "IV", 20), twitch: "sim_suspendido", status: "suspended", prizeEligible: true, role: "MIDDLE", main: "Zed", mainShare: 0.4, total: 180, remakes: 0, winRate: 0.5, kda: { k: 8, d: 5.5, a: 5 }, perfectRate: 0.03, streakCap: 8, hours: [20, 22], scenario: "Suspendido (sanción días 20–21, sin partidas esos días). Sigue elegible mientras no se defina otra cosa.", plan: (d) => (d === 19 || d === 20 ? [0, 0] : d % 8 === 3 ? [0, 2] : [1, 12]) },
    { key: "p17", alias: "Descalificado", gameName: "DescalificadoSim", region: "NA1", start: r("MASTER", "I", 120), twitch: null, status: "disqualified", prizeEligible: false, role: "JUNGLE", main: "Khazix", mainShare: 0.5, total: 240, remakes: 0, winRate: 0.64, kda: { k: 11, d: 1.6, a: 9 }, perfectRate: 0.2, streakCap: 8, hours: [14, 17], scenario: "Descalificado: KDA y racha de 15 que liderarían, pero no aparece en clasificaciones con premio.", lightDays: 4 },
    { key: "p18", alias: "Retirada Temprana", gameName: "RetiradaTemprana", region: "KR", start: r("PLATINUM", "III", 10), twitch: "RETIRADO", status: "withdrawn", prizeEligible: true, role: "BOTTOM", main: "Ezreal", mainShare: 0.4, total: 6, exact: true, remakes: 0, winRate: 0.5, kda: { k: 5, d: 5, a: 5 }, perfectRate: 0, streakCap: 8, hours: [19, 21], scenario: "Retirada (marcador RETIRADO y estado 'withdrawn') con pocas partidas (6).", plan: (d) => (d < 3 ? [2, 2] : [0, 0]) },
    { key: "p19", alias: "Retirado Tardío", gameName: "RetiradoTardio", region: "EUW1", start: r("DIAMOND", "II", 35), twitch: null, status: "withdrawn", prizeEligible: true, role: "TOP", main: "Fiora", mainShare: 0.4, total: 180, remakes: 0, winRate: 0.52, kda: { k: 6, d: 5, a: 5 }, perfectRate: 0.03, streakCap: 8, hours: [17, 20], scenario: "Retirado formalmente tras el día 22 (estado 'withdrawn').", lastDay: 21, lightDays: 2 },
    { key: "p20", alias: "Recién Llegado", gameName: "RecienLlegado", region: "LA2", start: null, twitch: null, status: "active", prizeEligible: true, role: "MIDDLE", main: null, mainShare: 0, total: 0, exact: true, remakes: 0, winRate: 0.5, kda: { k: 5, d: 5, a: 5 }, perfectRate: 0, streakCap: 8, hours: [20, 22], scenario: "Sin partidas ni clasificación (sin clasificar en Riot)." },
  ]
}

// ─────────────────────────────── Utilidades de tiempo ───────────────────────────────

function dayStartMs(cfg: GeneratorConfig, day: number) {
  return Date.parse(`${cfg.startDate}T00:00:00${CHILE_OFFSET}`) + day * DAY_MS
}

/** Tramo jugable del día: el primero empieza y el último termina a las EVENT_HOUR. */
function playWindow(cfg: GeneratorConfig, day: number): [number, number] {
  const base = dayStartMs(cfg, day)
  const edge = base + EVENT_HOUR * 60 * MIN_MS
  return [day === 0 ? edge : base, day === cfg.days - 1 ? edge : base + DAY_MS]
}

function chileDate(ms: number) {
  return new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10)
}

// ─────────────────────────────── Rango y LP ───────────────────────────────

function applyLp(rank: MockRank, delta: number): MockRank {
  let { tier, rank: div, lp } = rank
  if (tier === "MASTER" || tier === "GRANDMASTER" || tier === "CHALLENGER") {
    lp += delta
    if (lp < 0) return { tier: "DIAMOND", rank: "I", lp: 75 }
    tier = lp >= 700 ? "CHALLENGER" : lp >= 300 ? "GRANDMASTER" : "MASTER"
    return { tier, rank: "I", lp }
  }
  lp += delta
  if (lp >= 100) {
    const t = TIERS.indexOf(tier)
    const dv = DIVS.indexOf(div)
    if (dv < 3) return { tier, rank: DIVS[dv + 1], lp: lp - 100 }
    if (tier === "DIAMOND") return { tier: "MASTER", rank: "I", lp: lp - 100 }
    return { tier: TIERS[t + 1], rank: "IV", lp: lp - 100 }
  }
  if (lp < 0) {
    const t = TIERS.indexOf(tier)
    const dv = DIVS.indexOf(div)
    if (tier === "IRON" && div === "IV") return { tier, rank: div, lp: 0 }
    if (dv > 0) return { tier, rank: DIVS[dv - 1], lp: 75 }
    return { tier: TIERS[t - 1], rank: "I", lp: 75 }
  }
  return { tier, rank: div, lp }
}

/** Variación de LP determinista por partida (igual para los dos integrantes de un dúo). */
function lpDelta(matchKey: string, win: boolean) {
  const h = hashString(`${matchKey}:lp`)
  return win ? 16 + (h % 9) : -(14 + (h % 9))
}

// Misma escala que calcRankValue (src/utils): este script no puede importar código del proyecto.
const APEX_VALUE = 2900
const RANK_FLOOR = 1400 // Oro III, 0 LP
const RANK_CEILING = APEX_VALUE + 300 // Maestro, 300 LP

function rankToValue({ tier, rank, lp }: MockRank) {
  const t = TIERS.indexOf(tier)
  return t < 0 || t > TIERS.indexOf("DIAMOND") ? APEX_VALUE + lp : t * 400 + (DIVS.indexOf(rank) + 1) * 100 + lp
}

function valueToRank(value: number): MockRank {
  if (value >= APEX_VALUE) return { tier: "MASTER", rank: "I", lp: value - APEX_VALUE }
  const steps = Math.floor(value / 100) - 1
  return { tier: TIERS[Math.floor(steps / 4)], rank: DIVS[steps % 4], lp: value % 100 }
}

/**
 * Lleva todos los rangos al tramo Oro III – Maestro 300 LP conservando el orden entre jugadores.
 * Los extremos se toman de lo visible en la fecha simulada por defecto; lo posterior se limita al tramo.
 */
function compressRanks(participants: MockParticipant[], matches: MockMatchRow[], snapshots: MockSnapshot[], untilIso: string) {
  const visible = snapshots.filter((s) => s.takenAt <= untilIso).map(rankToValue)
  const lo = Math.min(...visible)
  const hi = Math.max(...visible)
  const compress = (rank: MockRank) => {
    const value = RANK_FLOOR + Math.round(((rankToValue(rank) - lo) / (hi - lo)) * (RANK_CEILING - RANK_FLOOR))
    return valueToRank(Math.min(RANK_CEILING, Math.max(RANK_FLOOR, value)))
  }
  for (const p of participants) if (p.startRank) p.startRank = compress(p.startRank)
  for (const m of matches) if (m.rankAfter) m.rankAfter = compress(m.rankAfter)
  for (const s of snapshots) Object.assign(s, compress(s))
}

/**
 * Nueva temporada: todos parten en Hierro IV 0 LP y suben, partida a partida (más rápido al principio),
 * hasta el rango que ya tenían en `untilIso`. Desde ahí la serie no cambia.
 */
function startFromIron(participants: MockParticipant[], matches: MockMatchRow[], snapshots: MockSnapshot[], untilIso: string) {
  const IRON_IV = 100
  const until = Date.parse(untilIso)
  const endOf = (m: MockMatchRow) => m.gameStartTimestamp + m.gameDuration * 1000
  for (const p of participants) {
    if (!p.startRank) continue
    const offset = rankToValue(p.startRank) - IRON_IV
    p.startRank = valueToRank(IRON_IV)
    const rows = matches.filter((m) => m.participantId === p.id && m.rankAfter).sort((a, b) => endOf(a) - endOf(b))
    const counts = (m: MockMatchRow) => m.gameDuration >= 300 && !m.onlyIn
    const total = rows.filter((m) => counts(m) && endOf(m) <= until).length
    let played = 0
    for (const m of rows) {
      if (counts(m)) played++
      const pending = Math.max(0, 1 - played / total) ** 2
      m.rankAfter = valueToRank(Math.max(IRON_IV, Math.round(rankToValue(m.rankAfter!) - offset * pending)))
    }
    for (const s of snapshots) {
      if (s.participantId !== p.id) continue
      const last = rows.filter((m) => endOf(m) <= Date.parse(s.takenAt)).at(-1)
      Object.assign(s, last?.rankAfter ?? p.startRank)
    }
  }
}

// ─────────────────────────────── Generación ───────────────────────────────

interface Draft {
  key: string
  ts: number
  duration: number
  win: boolean
  k: number
  d: number
  a: number
  champ: string
  role: string
  teamId: number
  remake: boolean
  tags: string[]
  variants?: MockMatchRow["variants"]
  onlyIn?: MockMatchRow["onlyIn"]
  hiddenIn?: MockMatchRow["hiddenIn"]
}

function dailyCounts(p: Profile, total: number, cfg: GeneratorConfig, rng: Rng): number[] {
  const days = cfg.days
  const bounds: [number, number][] = []
  const light = new Set<number>()
  const nLight = p.lightDays ?? 0
  while (light.size < Math.min(nLight, days)) light.add(rng.int(1, days - 2))
  for (let d = 0; d < days; d++) {
    if (p.plan) bounds.push(p.plan(d, days))
    else if (p.lastDay !== undefined && d > p.lastDay) bounds.push([0, 0])
    else if (light.has(d)) bounds.push([0, 2])
    else bounds.push([1, 16])
  }
  bounds[0] = [Math.min(bounds[0][0], 3), Math.min(bounds[0][1], 3)] // solo 3 h de juego
  const counts = bounds.map(([min]) => min)
  let remaining = total - counts.reduce((s, n) => s + n, 0)
  if (remaining < 0) throw new Error(`${p.key}: el plan diario exige más partidas que el total`)
  const weights = bounds.map(() => 0.5 + rng.float())
  let guard = 0
  while (remaining > 0) {
    if (++guard > 100_000) throw new Error(`${p.key}: el plan diario no admite ${total} partidas`)
    const open = counts.map((c, d) => (c < bounds[d][1] ? d : -1)).filter((d) => d >= 0)
    if (open.length === 0) throw new Error(`${p.key}: el plan diario no admite ${total} partidas`)
    const sum = open.reduce((s, d) => s + weights[d], 0)
    let x = rng.float() * sum
    let chosen = open[open.length - 1]
    for (const d of open) {
      x -= weights[d]
      if (x <= 0) {
        chosen = d
        break
      }
    }
    counts[chosen]++
    remaining--
  }
  return counts
}

/** Horarios de inicio de `n` partidas del día, sin salir del día (inicio en hora de Chile). */
function dayTimes(p: Profile, day: number, n: number, cfg: GeneratorConfig, rng: Rng, durations: number[]): number[] {
  const base = dayStartMs(cfg, day)
  const [from, to] = playWindow(cfg, day)
  if (n === 0) return []
  // Patrón nocturno: algunas partidas justo después de medianoche y otras justo antes.
  if (p.key === "p13" && n >= 2 && to - from === DAY_MS) {
    const times: number[] = []
    const early = Math.min(n - 1, rng.int(1, 2))
    let t = base + rng.int(2, 6) * MIN_MS
    for (let i = 0; i < early; i++) {
      times.push(t)
      t += durations[i] * 1000 + rng.int(3, 8) * MIN_MS
    }
    const rest = n - early
    const lateTotal = durations.slice(early).reduce((s, x) => s + x * 1000 + 5 * MIN_MS, 0)
    let tl = base + DAY_MS - 2 * MIN_MS - lateTotal
    tl = Math.max(tl, t)
    for (let i = 0; i < rest; i++) {
      times.push(tl)
      tl += durations[early + i] * 1000 + 5 * MIN_MS
    }
    times[times.length - 1] = Math.min(times[times.length - 1], base + DAY_MS - rng.int(1, 3) * MIN_MS)
    return times
  }
  const span = durations.reduce((s, x) => s + x * 1000 + 8 * MIN_MS, 0)
  const latest = to - 6 * MIN_MS - span
  const preferred = base + rng.int(p.hours[0] * 60, p.hours[1] * 60) * MIN_MS
  let t = Math.max(from + (day === 0 ? 5 : 20) * MIN_MS, Math.min(preferred, latest))
  const times: number[] = []
  for (let i = 0; i < n; i++) {
    times.push(t)
    t += durations[i] * 1000 + rng.int(3, 12) * MIN_MS
  }
  return times
}

function winSequence(n: number, p: Profile, rng: Rng): boolean[] {
  const out: boolean[] = []
  for (let i = 0; i < n; i++) {
    const prev = out[i - 1]
    const pw = prev === undefined ? p.winRate : prev ? p.winRate + 0.07 : p.winRate - 0.07
    out.push(rng.chance(pw))
  }
  capStreaks(out, p.streakCap)
  return out
}

function capStreaks(seq: boolean[], cap: number) {
  let run = 0
  for (let i = 0; i < seq.length; i++) {
    run = seq[i] ? run + 1 : 0
    if (run > cap) {
      seq[i] = false
      run = 0
    }
  }
}

function pickChampion(p: Profile, rng: Rng): { champ: string; role: string } {
  if (p.main && rng.chance(p.mainShare)) return { champ: p.main, role: p.role }
  if (rng.chance(0.75)) {
    const role = rng.chance(0.85) ? p.role : rng.pick(ROLES)
    return { champ: rng.pick(ROLE_POOLS[role]), role }
  }
  const champ = rng.pick(ALL_CHAMPIONS)
  return { champ, role: ROLES.find((role) => ROLE_POOLS[role].includes(champ)) ?? p.role }
}

function statLine(p: Profile, win: boolean, rng: Rng) {
  const boost = win ? 1.18 : 0.85
  const k = rng.around(p.kda.k * boost, p.kda.k * 0.8)
  const a = rng.around(p.kda.a * boost, p.kda.a * 0.7)
  const d = rng.chance(p.perfectRate * (win ? 1.4 : 0.6)) ? 0 : Math.max(1, rng.around(p.kda.d / boost, p.kda.d * 0.7))
  return { k: d === 0 && k + a === 0 ? 1 : k, d, a }
}

function buildDrafts(p: Profile, cfg: GeneratorConfig, rng: Rng): Draft[] {
  const total = p.exact ? p.total : Math.round(p.total * cfg.scale)
  if (total === 0) return []
  const counts = dailyCounts(p, total, cfg, rng)
  const drafts: Draft[] = []
  let seq = 0
  for (let day = 0; day < cfg.days; day++) {
    const n = counts[day]
    const durations = Array.from({ length: n }, () => rng.int(1150, 2350))
    const times = dayTimes(p, day, n, cfg, rng, durations)
    for (let i = 0; i < n; i++) {
      const { champ, role } = pickChampion(p, rng)
      drafts.push({
        key: `${p.key}-${seq++}`, ts: times[i], duration: durations[i], win: false, k: 0, d: 0, a: 0,
        champ, role, teamId: rng.chance(0.5) ? 100 : 200, remake: false, tags: [],
      })
    }
  }
  drafts.sort((x, y) => x.ts - y.ts)
  const wins = winSequence(drafts.length, p, rng)
  drafts.forEach((m, i) => {
    m.win = wins[i]
    Object.assign(m, statLine(p, m.win, rng))
  })
  // Remakes (< 5 min): no suman ni cortan rachas.
  const candidates = drafts.map((_, i) => i).filter((i) => i > 3 && i < drafts.length - 3)
  for (let i = 0; i < p.remakes && candidates.length > 0; i++) {
    const idx = candidates.splice(rng.int(0, candidates.length - 1), 1)[0]
    const m = drafts[idx]
    m.remake = true
    m.duration = rng.int(185, 285)
    m.k = 0
    m.d = rng.int(0, 1)
    m.a = 0
    m.tags.push("remake")
  }
  return drafts
}

/** Fuerza un bloque de victorias [at, at+len) con derrotas en los bordes. */
function forceStreak(drafts: Draft[], at: number, len: number) {
  for (let i = at; i < at + len; i++) drafts[i].win = true
  if (at > 0) drafts[at - 1].win = false
  if (at + len < drafts.length) drafts[at + len].win = false
}

export function generateDataset(config: Partial<GeneratorConfig> = {}): MockDataset {
  const cfg = { ...DEFAULT_CONFIG, ...config }
  const rng = new Rng(cfg.seed)
  const specs = profiles()
  const startIso = `${cfg.startDate}T${EVENT_HOUR}:00:00${CHILE_OFFSET}`

  const participants: MockParticipant[] = specs.map((p, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(4, "0")}${rng.hex(8)}`,
    gameName: p.gameName,
    tagLine: "SIM",
    alias: p.alias,
    twitchUsername: p.twitch,
    active: true,
    region: p.region,
    puuid: `sim-puuid-${p.key}-${rng.hex(40)}`,
    competitionStatus: p.status,
    prizeEligible: p.prizeEligible,
    createdAt: new Date(Date.parse(startIso) - (30 - i) * DAY_MS).toISOString(),
    startRank: p.start,
    seasonRecord: { wins: rng.int(40, 220), losses: rng.int(40, 210) },
    mainRole: p.role,
    mainChampion: p.main,
    scenario: p.scenario,
  }))
  const byKey = new Map(specs.map((p, i) => [p.key, participants[i]]))

  const drafts = new Map<string, Draft[]>()
  for (const p of specs) drafts.set(p.key, buildDrafts(p, cfg, rng))

  // ── Gemelos de KDA: Kraken Rojo replica el K/D/A de Kraken Azul partida a partida.
  const kA = drafts.get("p02")!
  const kB = drafts.get("p03")!
  kB.forEach((m, i) => Object.assign(m, { k: kA[i].k, d: kA[i].d, a: kA[i].a }))
  const tieIdx = kB.findIndex((m, i) => i > 100 && m.d > 0)
  kB[tieIdx].variants = { kdaTie: { deaths: kB[tieIdx].d } }
  kB[tieIdx].d += 1
  kB[tieIdx].tags.push("kda-tie-breaker")

  // ── Gemelas de racha: C con rachas 14 y 9; D copia los bloques (la partida 14 es derrota).
  const c = drafts.get("p04")!
  const dd = drafts.get("p05")!
  const [c14, c9, d14, d9] = [60, 150, 95, 190]
  forceStreak(c, c14, 14)
  forceStreak(c, c9, 9)
  forceStreak(dd, d14, 14)
  forceStreak(dd, d9, 9)
  for (let i = 0; i < 14; i++) Object.assign(dd[d14 + i], { k: c[c14 + i].k, d: c[c14 + i].d, a: c[c14 + i].a })
  for (let i = 0; i < 9; i++) Object.assign(dd[d9 + i], { k: c[c9 + i].k, d: c[c9 + i].d, a: c[c9 + i].a })
  dd[d14 + 13].win = false
  dd[d14 + 13].variants = { streakTie: { win: true } }
  dd[d14 + 13].tags.push("streak-tie-breaker")
  for (let i = 0; i < 14; i++) c[c14 + i].tags.push("streak-14")
  for (let i = 0; i < 9; i++) c[c9 + i].tags.push("streak-9")

  // ── Descalificado: racha de 15 (lideraría, pero queda excluido).
  forceStreak(drafts.get("p17")!, 70, 15)
  // ── Aurora: racha de 12 (> 10).
  forceStreak(drafts.get("p01")!, 200, 12)

  // ── Dúo: B juega exactamente las mismas partidas que A (mismo equipo y resultado).
  const duoA = drafts.get("p08")!
  const duoBSpec = specs.find((p) => p.key === "p09")!
  const duoB: Draft[] = duoA.map((m) => {
    // Lulu solo cuando A juega Caitlyn: mismas victorias con el campeón principal (empate en Especialista).
    let champ = "Lulu"
    if (m.champ !== "Caitlyn") {
      do champ = pickChampion(duoBSpec, rng).champ
      while (champ === "Lulu")
    }
    const s = statLine(duoBSpec, m.win, rng)
    return { ...m, champ, role: "UTILITY", k: s.k, d: s.d, a: s.a, tags: [...m.tags, "duo"], variants: undefined }
  })
  duoA.forEach((m) => m.tags.push("duo"))
  drafts.set("p09", duoB)

  // ── Constante Fiel: con 'Empate en El Constante' aparece una tercera partida el día 18.
  const fiel = drafts.get("p07")!
  const day17 = fiel.filter((m) => m.ts >= dayStartMs(cfg, 17) && m.ts < dayStartMs(cfg, 18))
  const lastOf17 = day17[day17.length - 1]
  fiel.push({
    ...lastOf17, key: "p07-extra", ts: lastOf17.ts + (lastOf17.duration + 9 * 60) * 1000, win: true, k: 4, d: 3, a: 9,
    tags: ["constant-tie-extra"], onlyIn: ["constantTie"], variants: undefined,
  })
  fiel.sort((x, y) => x.ts - y.ts)

  // ── Partidas 0/0/0 válidas (no remakes) para Hierro Nocturno.
  const iron = drafts.get("p13")!
  iron.filter((m) => !m.remake).slice(30, 34).forEach((m) => {
    Object.assign(m, { k: 0, d: 0, a: 0, win: false })
    m.tags.push("zero")
  })

  // ── Duelos (rivales en la misma partida) para la sección de coincidencias.
  addDuels(drafts.get("p10")!, drafts.get("p11")!, 6, cfg)
  addDuels(drafts.get("p06")!, drafts.get("p16")!, 5, cfg)

  // ── Identificadores de partida por plataforma, en orden cronológico.
  const all: { p: Profile; m: Draft }[] = specs.flatMap((p) => drafts.get(p.key)!.map((m) => ({ p, m })))
  const unique = new Map<string, { ts: number; region: string }>()
  for (const { p, m } of all) if (!unique.has(m.key)) unique.set(m.key, { ts: m.ts, region: p.region })
  const ids = new Map<string, string>()
  const perRegion = new Map<string, number>()
  for (const [key, v] of [...unique.entries()].sort((x, y) => x[1].ts - y[1].ts || x[0].localeCompare(y[0]))) {
    const n = (perRegion.get(v.region) ?? 7_100_000_000) + rng.int(3, 900)
    perRegion.set(v.region, n)
    ids.set(key, `${v.region}_${n}`)
  }

  // ── Plantillas de 10 jugadores por partida (los participantes reales del torneo incluidos).
  const rosters = new Map<string, MockRosterEntry[]>()
  for (const { p, m } of all) {
    const roster = rosters.get(m.key) ?? []
    roster.push({ puuid: byKey.get(p.key)!.puuid, championName: m.champ, teamId: m.teamId, name: byKey.get(p.key)!.gameName })
    rosters.set(m.key, roster)
  }
  for (const [key, roster] of rosters) {
    const used = new Set(roster.map((x) => x.championName))
    for (const team of [100, 200]) {
      while (roster.filter((x) => x.teamId === team).length < 5) {
        let champ = rng.pick(ALL_CHAMPIONS)
        while (used.has(champ)) champ = rng.pick(ALL_CHAMPIONS)
        used.add(champ)
        roster.push({ puuid: `sim-rival-${rng.hex(36)}`, championName: champ, teamId: team, name: `${rng.pick(NAME_A)}${rng.pick(NAME_B)}${rng.int(1, 99)}` })
      }
    }
    roster.sort((x, y) => x.teamId - y.teamId)
    rosters.set(key, roster)
  }

  // ── Filas finales: LP, ingesta, estadísticas secundarias.
  const matches: MockMatchRow[] = []
  /** Convierte los borradores de un perfil en filas (misma secuencia aleatoria que antes de RF-126). */
  const pushRows = (p: Profile, part: MockParticipant, list: Draft[], rng: Rng) => {
    let rank = p.start
    for (const m of list.sort((x, y) => x.ts - y.ts)) {
      if (rank && !m.remake && !m.onlyIn) rank = applyLp(rank, lpDelta(m.key, m.win))
      const end = m.ts + m.duration * 1000
      let ingested = Math.ceil(end / 3_600_000) * 3_600_000 + 7 * MIN_MS
      const tags = [...m.tags]
      if (p.key === "p13" && m.ts >= dayStartMs(cfg, 9) && m.ts < dayStartMs(cfg, 12)) {
        ingested = dayStartMs(cfg, 12) + (14 * 60 + 7) * MIN_MS
        tags.push("retroactive")
      }
      const local = new Date(m.ts - 3 * 3_600_000)
      const minutes = local.getUTCHours() * 60 + local.getUTCMinutes()
      if (minutes >= 23 * 60 + 30 || minutes <= 30) tags.push("near-midnight")
      if (!m.remake && m.d === 0 && m.k + m.a >= 1) tags.push("perfect")
      const minutesPlayed = m.duration / 60
      const csPerMin = m.role === "UTILITY" ? 1.2 : m.role === "JUNGLE" ? 5.6 : 7.1
      const teamKills = m.k + m.a + rng.int(4, 22)
      const dpm = m.remake ? 0 : Math.round((m.role === "UTILITY" ? 380 : 620) * (0.75 + rng.float() * 0.6) * (m.win ? 1.1 : 0.95))
      const hidden: MockMatchRow["hiddenIn"] = m.hiddenIn ? [...m.hiddenIn] : []
      matches.push({
        matchId: ids.get(m.key)!,
        participantId: part.id,
        gameStartTimestamp: m.ts,
        gameDuration: m.duration,
        queueId: 420,
        gameMode: "CLASSIC",
        championName: m.champ,
        win: m.win,
        kills: m.k,
        deaths: m.d,
        assists: m.a,
        teamId: m.teamId,
        teamPosition: m.role,
        totalMinionsKilled: m.remake ? rng.int(0, 12) : Math.round(csPerMin * minutesPlayed * (0.8 + rng.float() * 0.4)),
        goldEarned: m.remake ? rng.int(500, 900) : Math.round(minutesPlayed * (330 + rng.int(0, 140))),
        totalDamageDealtToChampions: Math.round(dpm * minutesPlayed),
        damagePerMinute: dpm,
        killParticipation: m.remake ? 0 : Math.round(((m.k + m.a) / Math.max(1, teamKills)) * 1000) / 1000,
        visionScore: m.remake ? 0 : Math.round(minutesPlayed * (m.role === "UTILITY" ? 2.2 : 0.9)),
        keystoneId: rng.pick(KEYSTONES),
        items: [...Array.from({ length: 6 }, (_, slot) => (m.remake || slot > 3 + rng.int(0, 2) ? 0 : rng.pick(ITEMS))), rng.pick(TRINKETS)],
        ingestedAt: new Date(ingested).toISOString(),
        rankAfter: rank ? { ...rank } : null,
        participants: rosters.get(m.key)!,
        tags,
        ...(m.variants ? { variants: m.variants } : {}),
        ...(m.onlyIn ? { onlyIn: m.onlyIn } : {}),
        ...(hidden.length ? { hiddenIn: hidden } : {}),
      })
    }
  }
  for (const p of specs) pushRows(p, byKey.get(p.key)!, drafts.get(p.key)!, rng)

  // ── Snapshots diarios a las 00:10 (días 9 y 10 sin snapshot: falla del proceso diario).
  const snapshots: MockSnapshot[] = []
  for (const p of specs) {
    const part = byKey.get(p.key)!
    if (!p.start) continue
    const rows = matches.filter((m) => m.participantId === part.id && !m.onlyIn).sort((x, y) => x.gameStartTimestamp - y.gameStartTimestamp)
    for (let day = 0; day < cfg.days; day++) {
      if (day === 8 || day === 9 || rng.chance(0.04)) continue
      const takenAt = playWindow(cfg, day)[0] + 10 * MIN_MS
      const before = rows.filter((m) => m.gameStartTimestamp + m.gameDuration * 1000 <= takenAt && m.rankAfter)
      const rank = before.length ? before[before.length - 1].rankAfter! : p.start
      snapshots.push({ participantId: part.id, date: chileDate(takenAt), tier: rank.tier, rank: rank.rank, lp: rank.lp, takenAt: new Date(takenAt).toISOString() })
    }
  }

  const streamable = specs.filter((p) => p.twitch && p.twitch !== "RETIRADO")
  const titles = ["Rumbo a la cima — clasificatorias", "Maratón de clasificatorias", "Probando campeones nuevos", "Duo con la comunidad", "Clasificatorias y charla", "Subiendo con calma"]
  const streams: MockStream[] = streamable.map((p, i) => ({
    participantId: byKey.get(p.key)!.id,
    twitchUsername: p.twitch!,
    title: `${titles[i % titles.length]} · ${p.alias}`,
    viewers: [1840, 960, 455, 230, 120, 64][i] ?? 50,
    startedMinutesAgo: [95, 38, 210, 15, 70, 140][i] ?? 30,
    initiallyLive: i < 3,
  }))

  // Ciclo 7 (RF-C7-05): sin registro de pagos. El pozo se calcula con los participantes
  // confirmados (no retirados) y se congela al inicio.

  const pid = (key: string) => byKey.get(key)!.id
  const sanctions: MockSanction[] = [
    { id: "sanction-0001", participantId: pid("p13"), kind: "warning", reason: "Flameo en el chat de partida (primera infracción ordinaria).", startsAt: new Date(dayStartMs(cfg, 6)).toISOString(), endsAt: null },
    { id: "sanction-0002", participantId: pid("p16"), kind: "suspension", reason: "Reincidencia en conducta tóxica: suspensión de dos días.", startsAt: new Date(dayStartMs(cfg, 19)).toISOString(), endsAt: new Date(dayStartMs(cfg, 21)).toISOString() },
    { id: "sanction-0003", participantId: pid("p17"), kind: "disqualification", reason: "Manipulación de resultados comprobada.", startsAt: new Date(dayStartMs(cfg, 24)).toISOString(), endsAt: null },
  ]
  const draws: MockDraw[] = []

  // ── RF-126 — Perfiles adicionales del ciclo 5 con un generador aleatorio PROPIO: no alteran la
  // secuencia de los 20 perfiles anteriores (sus partidas, rangos y escenarios no cambian).
  addCycle5Profiles({ cfg, participants, matches, snapshots, sanctions, rosters, ids, pushRows, startIso })

  const event: MockEvent = {
    name: "SoloGae 2 · Simulación",
    start: startIso,
    end: `${chileDate(dayStartMs(cfg, cfg.days - 1))}T${EVENT_HOUR}:00:00${CHILE_OFFSET}`,
    timeZone: "America/Santiago",
    days: cfg.days,
    entryFeeClp: 15000,
    defaultSimulatedNow: new Date(dayStartMs(cfg, Math.min(19, cfg.days - 1)) + (21 * 60 + 30) * MIN_MS).toISOString(),
    seed: cfg.seed,
  }
  compressRanks(participants, matches, snapshots, event.defaultSimulatedNow)
  startFromIron(participants, matches, snapshots, event.defaultSimulatedNow)
  return { event, participants, matches, snapshots, streams, sanctions, draws }
}

interface Cycle5Context {
  cfg: GeneratorConfig
  participants: MockParticipant[]
  matches: MockMatchRow[]
  snapshots: MockSnapshot[]
  sanctions: MockSanction[]
  rosters: Map<string, MockRosterEntry[]>
  ids: Map<string, string>
  pushRows: (p: Profile, part: MockParticipant, list: Draft[], rng: Rng) => void
  startIso: string
}

/**
 * RF-126 — Especialista con 49 / 50 / 51 partidas con un mismo campeón, un jugador con más de
 * 50 partidas pero menos de 50 con cada campeón, y un jugador con varias suspensiones
 * (superpuestas y separadas) con partidas antes, durante y después.
 */
function cycle5Profiles(): (Profile & { champCount?: number; pool: string[] })[] {
  const base = { twitch: null, status: "active" as CompetitionStatus, prizeEligible: true, remakes: 0, exact: true, perfectRate: 0.03, streakCap: 7, kda: { k: 6, d: 5, a: 6 }, lightDays: 6 }
  return [
    { ...base, key: "x01", alias: "OTP 49", gameName: "Otp49", region: "LA2", start: r("GOLD", "II", 40), role: "MIDDLE", main: "Yasuo", mainShare: 1, total: 90, winRate: 0.62, hours: [17, 19], champCount: 49, pool: ["Ahri", "Syndra", "Orianna"], scenario: "49 partidas con Yasuo (muchas victorias): desde el ciclo 6 compite en Especialista (sin mínimo de partidas)." },
    { ...base, key: "x02", alias: "OTP 50", gameName: "Otp50", region: "LA2", start: r("GOLD", "III", 20), role: "TOP", main: "Yone", mainShare: 1, total: 90, winRate: 0.5, hours: [18, 20], champCount: 50, pool: ["Garen", "Darius", "Camille"], scenario: "Exactamente 50 partidas con Yone: compite en Especialista (sin mínimo)." },
    { ...base, key: "x03", alias: "OTP 51", gameName: "Otp51", region: "LA1", start: r("SILVER", "I", 60), role: "JUNGLE", main: "Sett", mainShare: 1, total: 90, winRate: 0.5, hours: [19, 21], champCount: 51, pool: ["LeeSin", "Viego", "Hecarim"], scenario: "51 partidas con Sett: compite en Especialista (sin mínimo)." },
    { ...base, key: "x04", alias: "Variado 130", gameName: "Variado130", region: "BR1", start: r("SILVER", "III", 30), role: "BOTTOM", main: null, mainShare: 0, total: 130, winRate: 0.55, hours: [16, 18], pool: ["Jinx", "Caitlyn", "Ezreal", "Jhin"], scenario: "130 partidas válidas repartidas entre 4 campeones (< 50 con cada uno): compite con el campeón de más victorias." },
    { ...base, key: "x05", alias: "Suspensión Múltiple", gameName: "SuspensionMultiple", region: "LA2", start: r("PLATINUM", "II", 30), role: "UTILITY", main: "Leona", mainShare: 0.3, total: 170, winRate: 0.5, hours: [12, 15], lightDays: 2, pool: [], scenario: "RF-123: tres suspensiones (días 8–10 y 9–12 superpuestas, y días 22–23) con partidas antes, durante y después: las partidas suspendidas no cuentan." },
  ]
}

function addCycle5Profiles(ctx: Cycle5Context) {
  const { cfg } = ctx
  const rng = new Rng(cfg.seed ^ 0x5c5c5)
  const specs = cycle5Profiles()
  specs.forEach((p, i) => {
    const part: MockParticipant = {
      id: `00000000-0000-4000-8500-${String(i + 1).padStart(4, "0")}${rng.hex(8)}`,
      gameName: p.gameName, tagLine: "SIM", alias: p.alias, twitchUsername: p.twitch, active: true, region: p.region,
      puuid: `sim-puuid-${p.key}-${rng.hex(40)}`, competitionStatus: p.status, prizeEligible: p.prizeEligible,
      createdAt: new Date(Date.parse(ctx.startIso) - (9 - i) * DAY_MS).toISOString(),
      startRank: p.start, seasonRecord: { wins: rng.int(40, 220), losses: rng.int(40, 210) }, mainRole: p.role,
      mainChampion: p.main, scenario: p.scenario,
    }
    ctx.participants.push(part)
    const list = buildDrafts(p, cfg, rng)
    // Campeones exactos: las primeras `champCount` partidas con el principal; el resto, rotando el grupo.
    list.forEach((m, idx) => {
      if (p.pool.length === 0) return
      if (p.champCount !== undefined && idx < p.champCount) m.champ = p.main!
      else m.champ = p.pool[idx % p.pool.length]
    })
    if (p.champCount !== undefined) {
      // Intercala el campeón principal en el tiempo (no solo al principio).
      const champs = list.map((m) => m.champ)
      for (let k = champs.length - 1; k > 0; k--) {
        const j = rng.int(0, k)
        ;[champs[k], champs[j]] = [champs[j], champs[k]]
      }
      list.forEach((m, idx) => (m.champ = champs[idx]))
    }
    let n = 8_100_000_000 + i * 10_000_000
    for (const m of list) {
      n += rng.int(3, 900)
      ctx.ids.set(m.key, `${p.region}_${n}`)
      const roster: MockRosterEntry[] = [{ puuid: part.puuid, championName: m.champ, teamId: m.teamId, name: part.gameName }]
      const used = new Set([m.champ])
      for (const team of [100, 200]) {
        while (roster.filter((x) => x.teamId === team).length < 5) {
          let champ = rng.pick(ALL_CHAMPIONS)
          while (used.has(champ)) champ = rng.pick(ALL_CHAMPIONS)
          used.add(champ)
          roster.push({ puuid: `sim-rival-${rng.hex(36)}`, championName: champ, teamId: team, name: `${rng.pick(NAME_A)}${rng.pick(NAME_B)}${rng.int(1, 99)}` })
        }
      }
      ctx.rosters.set(m.key, roster.sort((x, y) => x.teamId - y.teamId))
    }
    ctx.pushRows(p, part, list, rng)
    const rows = ctx.matches.filter((m) => m.participantId === part.id).sort((x, y) => x.gameStartTimestamp - y.gameStartTimestamp)
    for (let day = 0; day < cfg.days; day++) {
      if (day === 8 || day === 9) continue
      const takenAt = playWindow(cfg, day)[0] + 10 * MIN_MS
      const before = rows.filter((m) => m.gameStartTimestamp + m.gameDuration * 1000 <= takenAt && m.rankAfter)
      const rank = before.length ? before[before.length - 1].rankAfter! : p.start!
      ctx.snapshots.push({ participantId: part.id, date: chileDate(takenAt), tier: rank.tier, rank: rank.rank, lp: rank.lp, takenAt: new Date(takenAt).toISOString() })
    }
    if (p.key === "x05") {
      const at = (d: number) => new Date(dayStartMs(cfg, d)).toISOString()
      ctx.sanctions.push(
        { id: "sanction-0004", participantId: part.id, kind: "suspension", reason: "Simulación RF-123: primera suspensión.", startsAt: at(7), endsAt: at(10) },
        { id: "sanction-0005", participantId: part.id, kind: "suspension", reason: "Simulación RF-123: suspensión superpuesta.", startsAt: at(8), endsAt: at(12) },
        { id: "sanction-0006", participantId: part.id, kind: "suspension", reason: "Simulación RF-123: segunda suspensión separada.", startsAt: at(21), endsAt: at(23) },
      )
    }
  })
}

/** Convierte `count` partidas de Q en duelos contra P (misma partida, equipos y resultados opuestos). */
function addDuels(p: Draft[], q: Draft[], count: number, cfg: GeneratorConfig) {
  let made = 0
  for (let day = 2; day < cfg.days && made < count; day += 3) {
    const lo = dayStartMs(cfg, day)
    const hi = lo + DAY_MS
    const mp = p.find((m) => m.ts >= lo && m.ts < hi && !m.remake && !m.variants && !m.onlyIn)
    const mq = q.find((m) => m.ts >= lo && m.ts < hi && !m.remake && !m.variants && !m.onlyIn && !m.tags.includes("duel"))
    if (!mp || !mq) continue
    Object.assign(mq, { key: mp.key, ts: mp.ts, duration: mp.duration, teamId: mp.teamId === 100 ? 200 : 100, win: !mp.win })
    mq.tags.push("duel")
    mp.tags.push("duel")
    made++
  }
}

// ─────────────────────────────── CLI ───────────────────────────────

function parseArgs(argv: string[]): Partial<GeneratorConfig> {
  const out: Partial<GeneratorConfig> = {}
  for (const arg of argv) {
    const [k, v] = arg.replace(/^--/, "").split("=")
    if (k === "seed" && v) out.seed = Number(v)
    if (k === "scale" && v) out.scale = Number(v)
    if (k === "start" && v) out.startDate = v
    if (k === "days" && v) out.days = Number(v)
  }
  if (out.seed !== undefined && !Number.isInteger(out.seed)) throw new Error("--seed debe ser un entero")
  if (out.scale !== undefined && !(out.scale > 0 && out.scale <= 3)) throw new Error("--scale debe estar entre 0 y 3")
  if (out.days !== undefined && !(Number.isInteger(out.days) && out.days >= 8 && out.days <= 60)) throw new Error("--days debe estar entre 8 y 60")
  if (out.startDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(out.startDate)) throw new Error("--start debe tener formato AAAA-MM-DD")
  return out
}

export function writeDataset(ds: MockDataset, dir: string) {
  mkdirSync(dir, { recursive: true })
  const write = (name: string, value: unknown, pretty = true) =>
    writeFileSync(path.join(dir, name), `${JSON.stringify(value, null, pretty ? 2 : undefined)}\n`, "utf8")
  write("event.json", ds.event)
  write("participants.json", ds.participants)
  write("matches.json", ds.matches, false)
  write("snapshots.json", ds.snapshots, false)
  write("streams.json", ds.streams)
  write("sanctions.json", ds.sanctions)
  write("draws.json", ds.draws)
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) {
  const cfg = parseArgs(process.argv.slice(2))
  const ds = generateDataset(cfg)
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "data")
  writeDataset(ds, dir)
  const champs = new Set(ds.matches.map((m) => m.championName)).size
  const regions = new Set(ds.participants.map((p) => p.region)).size
  console.log(
    `[mock] Datos generados en mocks/data (semilla ${ds.event.seed}): ${ds.participants.length} participantes, ` +
      `${ds.matches.filter((m) => !m.onlyIn).length} partidas (+${ds.matches.filter((m) => m.onlyIn).length} de escenarios), ` +
      `${ds.snapshots.length} snapshots, ${champs} campeones, ${regions} servidores, ${ds.event.days} días.`,
  )
}
