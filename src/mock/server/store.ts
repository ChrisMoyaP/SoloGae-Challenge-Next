import { readFileSync } from "node:fs"
import path from "node:path"
import type {
  CompetitionStatus, MockDataset, MockDraw, MockMatchRow, MockOverlay, MockParticipant,
  MockRank, MockSanction, MockSnapshot, MockStream,
} from "../../../mocks/types"
import { getEventConfig } from "@/constants/events"
import { realNow } from "@/mock/clock"
import { applyDemoOverrides, demoClockOffset } from "@/mock/demo"
import { isDemoMode } from "@/mock/guard"
import { emptyMemoryClosure, type MemoryClosureState } from "@/lib/closure/repository"
import { emptyMemoryOps, type MemoryOpsState } from "@/lib/ops/repository"

/**
 * RF-84/86/88 — Estado del modo simulación (solo memoria del proceso de `next dev`).
 * Los JSON de mocks/data son la referencia de solo lectura: las operaciones administrativas
 * simuladas trabajan sobre copias y "Restablecer simulación" vuelve al estado original.
 */
export type TwitchMode = "live" | "error" | "loading"
/**
 * Ciclo 7 — Falla simulada de Riot para los trabajos programados (ingesta/snapshot):
 * error 5xx, límite 429 (con Retry-After) o clave rechazada 401/403. Solo afecta a la simulación.
 */
export type RiotFault = "none" | "server_error" | "rate_limit" | "key_expired"
export const RIOT_FAULTS: readonly RiotFault[] = ["none", "server_error", "rate_limit", "key_expired"]
/** RF-104 — Resultado simulado del formulario de contacto (nunca se envían correos reales). */
export type ContactMockMode = "success" | "provider_error" | "disabled" | "rate_limited"
export const CONTACT_MOCK_MODES: readonly ContactMockMode[] = ["success", "provider_error", "disabled", "rate_limited"]

export interface MockState {
  /** Instante simulado en el ancla (ms) y hora real del ancla. */
  simAnchorMs: number
  realAnchorMs: number
  frozen: boolean
  overlays: MockOverlay[]
  apiErrors: boolean
  /** `failPlatforms` (Ciclo 8): plataformas que fallan por separado (Twitch, Kick o YouTube). */
  twitch: { mode: TwitchMode; count: number; ended: string[]; failPlatforms?: string[] }
  contact: { mode: ContactMockMode }
  /** Ciclo 7: falla de Riot y tope de solicitudes por ejecución (ingesta parcial / deadline). */
  jobs: { riotFault: RiotFault; requestBudget: number | null }
  scenario: string
}

export interface MockWorld {
  data: MockDataset
  participants: MockParticipant[]
  sanctions: MockSanction[]
  draws: MockDraw[]
  /** RF-C6-14 — Cierre del torneo simulado (capturas, aprobación y resultados congelados). */
  closure: MemoryClosureState
  /** Ciclo 7 — Trabajos programados, capturas, línea base y pozo simulados (memoria). */
  ops: MemoryOpsState
  /** Ciclo 7 — Partidas "guardadas" por la ingesta simulada (matchId|participantId). */
  ingested: Set<string>
  state: MockState
  /** Índices derivados (se recalculan al cargar). */
  matchTimes: Map<MockMatchRow, { ingested: number; end: number }>
}

const KEY = "__SOLOGAE_MOCK_SERVER__"
type Holder = { [KEY]?: MockWorld }

export const MOCK_DATA_DIR = path.join(process.cwd(), "mocks", "data")

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(MOCK_DATA_DIR, file), "utf8")) as T
}

export function loadDataset(): MockDataset {
  // RF-101: en DEMO, Flyypy y sin streams ficticios. Si los JSON no se pueden leer, el error se
  // propaga (la ruta responde 500): nunca se recurre a otra fuente de datos.
  if (isDemoMode()) return applyDemoOverrides(readDataset())
  return withStreamPlatforms(readDataset())
}

const PLATFORM_CYCLE = ["twitch", "kick", "youtube"] as const

/**
 * Ciclo 8 — Transmisiones ficticias de las tres plataformas (Twitch, Kick, YouTube, alternadas). Cada
 * participante con stream recibe su `streamUrl` canónico; los de Kick y YouTube no tienen Twitch.
 */
export function withStreamPlatforms(data: MockDataset): MockDataset {
  data.streams.forEach((s, i) => {
    const platform = s.platform ?? PLATFORM_CYCLE[i % PLATFORM_CYCLE.length]
    s.platform = platform
    const p = data.participants.find((x) => x.id === s.participantId)
    if (!p) return
    const ch = s.twitchUsername.toLowerCase()
    p.streamUrl = platform === "twitch" ? `https://www.twitch.tv/${ch}` : platform === "kick" ? `https://kick.com/${ch}` : `https://www.youtube.com/@${ch}`
    if (platform !== "twitch") p.twitchUsername = null
  })
  return data
}

function readDataset(): MockDataset {
  return {
    event: readJson("event.json"),
    participants: readJson("participants.json"),
    matches: readJson("matches.json"),
    snapshots: readJson("snapshots.json"),
    streams: readJson("streams.json"),
    sanctions: readJson("sanctions.json"),
    draws: readJson("draws.json"),
  }
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

export function defaultState(data: MockDataset): MockState {
  return {
    simAnchorMs: Date.parse(data.event.defaultSimulatedNow),
    realAnchorMs: realNow(),
    frozen: false,
    overlays: [],
    apiErrors: false,
    twitch: { mode: "live", count: data.streams.filter((s) => s.initiallyLive).length, ended: [] },
    contact: { mode: "success" },
    jobs: { riotFault: "none", requestBudget: null },
    scenario: "Mitad del torneo (día 20, 21:30)",
  }
}

function buildWorld(data: MockDataset): MockWorld {
  const matchTimes = new Map<MockMatchRow, { ingested: number; end: number }>()
  for (const m of data.matches) {
    matchTimes.set(m, { ingested: Date.parse(m.ingestedAt), end: m.gameStartTimestamp + m.gameDuration * 1000 })
  }
  return {
    data,
    participants: clone(data.participants),
    sanctions: clone(data.sanctions),
    draws: clone(data.draws),
    closure: emptyMemoryClosure(),
    ops: emptyMemoryOps(),
    ingested: new Set(),
    state: defaultState(data),
    matchTimes,
  }
}

/** Mundo simulado compartido por todas las rutas (globalThis sobrevive a HMR y a bundles distintos). */
export function world(): MockWorld {
  const holder = globalThis as unknown as Holder
  if (!holder[KEY]) holder[KEY] = buildWorld(loadDataset())
  return holder[KEY]
}

/** Solo pruebas: inyecta un conjunto de datos. */
export function setWorldForTests(data: MockDataset | null) {
  const holder = globalThis as unknown as Holder
  holder[KEY] = data ? buildWorld(data) : undefined
}

/**
 * "Restablecer simulación": descarta los cambios en memoria y vuelve a leer mocks/data
 * (recoge los datos recién regenerados con `pnpm mock:generate` sin reiniciar).
 */
export function resetWorld(data: MockDataset = loadDataset()) {
  Object.assign(world(), buildWorld(data))
}

// ─────────────────────────────── Reloj simulado ───────────────────────────────

export function simNow(w: MockWorld = world()): number {
  // RF-101: la demo no tiene estado propio de reloj (instancias independientes): día fijo del
  // torneo a la hora actual de Chile, igual en servidor y navegador.
  if (isDemoMode()) {
    const real = realNow()
    return real + demoClockOffset(real, Date.parse(w.data.event.start))
  }
  const s = w.state
  return s.frozen ? s.simAnchorMs : s.simAnchorMs + (realNow() - s.realAnchorMs)
}

export function setSimNow(ms: number, frozen?: boolean) {
  const s = world().state
  s.simAnchorMs = ms
  s.realAnchorMs = realNow()
  if (frozen !== undefined) s.frozen = frozen
}

/** Desfase del reloj simulado respecto del real (para instalarlo en servidor y navegador). */
export function clockOffset(w: MockWorld = world()): number {
  return simNow(w) - realNow()
}

// ─────────────────────────────── Datos visibles ───────────────────────────────

function applyOverlays(m: MockMatchRow, overlays: MockOverlay[]): MockMatchRow | null {
  if (m.onlyIn && !m.onlyIn.some((o) => overlays.includes(o))) return null
  if (m.hiddenIn && m.hiddenIn.some((o) => overlays.includes(o))) return null
  if (!m.variants) return m
  let out = m
  for (const o of overlays) {
    const v = m.variants[o]
    if (v) out = { ...out, ...v }
  }
  return out
}

/** Partidas ya guardadas por la ingesta en el instante simulado (nunca partidas futuras). */
export function visibleMatches(w: MockWorld = world()): MockMatchRow[] {
  if (w.state.overlays.includes("noData")) return []
  const now = simNow(w)
  const ids = new Set(w.participants.map((p) => p.id))
  const out: MockMatchRow[] = []
  for (const m of w.data.matches) {
    if (!ids.has(m.participantId)) continue
    if (w.matchTimes.get(m)!.ingested > now) continue
    const v = applyOverlays(m, w.state.overlays)
    if (v) out.push(v)
  }
  return out
}

/** Partidas jugadas (terminadas) hasta el instante simulado, aunque aún no se hayan ingerido (vista de Riot). */
export function playedMatches(w: MockWorld = world()): MockMatchRow[] {
  if (w.state.overlays.includes("noData")) return []
  const now = simNow(w)
  const out: MockMatchRow[] = []
  for (const m of w.data.matches) {
    if (w.matchTimes.get(m)!.end > now) continue
    const v = applyOverlays(m, w.state.overlays)
    if (v) out.push(v)
  }
  return out
}

export function visibleSnapshots(w: MockWorld = world()): MockSnapshot[] {
  if (w.state.overlays.includes("noData")) return []
  const now = simNow(w)
  return w.data.snapshots.filter((s) => Date.parse(s.takenAt) <= now)
}

/** Rango "en vivo" según Riot en el instante simulado. */
export function liveRank(p: MockParticipant, w: MockWorld = world()): MockRank | null {
  if (w.state.overlays.includes("noData")) return null
  const now = simNow(w)
  let last: MockMatchRow | null = null
  for (const m of w.data.matches) {
    if (m.participantId !== p.id || m.onlyIn || !m.rankAfter) continue
    if (w.matchTimes.get(m)!.end > now) continue
    if (!last || m.gameStartTimestamp > last.gameStartTimestamp) last = m
  }
  return last?.rankAfter ?? p.startRank
}

export function activeStreams(w: MockWorld = world()): MockStream[] {
  const t = w.state.twitch
  return w.data.streams.slice(0, t.count).filter((s) => !t.ended.includes(s.twitchUsername))
}

// ─────────────────────────────── Operaciones administrativas simuladas ───────────────────────────────

export function findParticipant(id: string): MockParticipant {
  const p = world().participants.find((x) => x.id === id)
  if (!p) throw new Error("Participante simulado no encontrado")
  return p
}

export function setParticipantActive(id: string, active: boolean) {
  findParticipant(id).active = active
}

export function setCompetitionStatus(id: string, status: CompetitionStatus) {
  findParticipant(id).competitionStatus = status
}

export function setPrizeEligible(id: string, eligible: boolean) {
  findParticipant(id).prizeEligible = eligible
}

export function addSanction(id: string, kind: MockSanction["kind"], reason: string) {
  const w = world()
  findParticipant(id)
  w.sanctions.push({
    id: `sanction-sim-${w.sanctions.length + 1}`,
    participantId: id,
    kind,
    reason: reason.slice(0, 300) || "Sin motivo",
    startsAt: new Date(simNow(w)).toISOString(),
    endsAt: null,
  })
}

/** Inserción del importador (ON CONFLICT DO NOTHING sobre Riot ID sin mayúsculas). */
export function insertImportedParticipant(row: {
  gameName: string; tagLine: string; alias: string; twitchUsername: string | null; streamUrl?: string | null; active: boolean; region: string; puuid: string | null
}): string | null {
  const w = world()
  const key = `${row.gameName.toLowerCase()}#${row.tagLine.toLowerCase()}`
  if (w.participants.some((p) => `${p.gameName.toLowerCase()}#${p.tagLine.toLowerCase()}` === key)) return null
  const id = `00000000-0000-4000-9000-${String(w.participants.length + 1).padStart(12, "0")}`
  w.participants.push({
    id, gameName: row.gameName, tagLine: row.tagLine, alias: row.alias, twitchUsername: row.twitchUsername, streamUrl: row.streamUrl ?? null,
    active: row.active, region: row.region, puuid: row.puuid ?? `sim-puuid-import-${id.slice(-6)}`,
    competitionStatus: "active", prizeEligible: true, createdAt: new Date(simNow(w)).toISOString(),
    startRank: null, seasonRecord: { wins: 0, losses: 0 }, mainRole: "MIDDLE", mainChampion: null,
    scenario: "Importado en la simulación (CSV).",
  })
  return id
}

export function recordDraw(draw: MockDraw): boolean {
  const w = world()
  if (w.draws.some((d) => d.category === draw.category && d.eventKey === draw.eventKey)) return false
  w.draws.push(draw)
  return true
}

/** Resumen para el navegador (sin datos masivos). */
export function clientState(w: MockWorld = world()) {
  const cfg = getEventConfig()
  return {
    ...w.state,
    simNowMs: simNow(w),
    event: { start: cfg.startIso, end: cfg.endIso, days: w.data.event.days },
  }
}
export type MockClientState = ReturnType<typeof clientState>
