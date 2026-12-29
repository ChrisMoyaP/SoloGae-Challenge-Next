import { getEventPhase, type EventConfig, type EventPhase } from "@/constants/events"
import type { MatchEndContext, MatchValidationResult, ValidatedMatchRow } from "@/types/Ingest"
import type { OwnPlayerStats, StoredPlayerStats, StoredTeamMember } from "@/lib/publicDto"

export const SOLOQ_QUEUE_ID = 420
export const MATCH_IDS_PAGE_SIZE = 100

type UnknownRecord = Record<string, unknown>

function isRecord(v: unknown): v is UnknownRecord {
  return typeof v === "object" && v !== null && !Array.isArray(v)
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v)
}

function optNum(v: unknown, fallback: number): number {
  return isNum(v) ? v : fallback
}

function nullableNum(v: unknown): number | null {
  return isNum(v) ? v : null
}

function str(v: unknown): string {
  return typeof v === "string" ? v : ""
}

/** Estadísticas de un jugador: lo que Riot no entregue queda en `null`, nunca en 0. */
export function toStoredStats(x: UnknownRecord, isOwn: boolean): StoredPlayerStats {
  return {
    win: typeof x.win === "boolean" ? x.win : null,
    teamPosition: str(x.teamPosition),
    kills: nullableNum(x.kills),
    deaths: nullableNum(x.deaths),
    assists: nullableNum(x.assists),
    totalMinionsKilled: nullableNum(x.totalMinionsKilled),
    neutralMinionsKilled: nullableNum(x.neutralMinionsKilled),
    totalDamageDealtToChampions: nullableNum(x.totalDamageDealtToChampions),
    totalDamageTaken: nullableNum(x.totalDamageTaken),
    visionScore: nullableNum(x.visionScore),
    ...(isOwn ? { own: toOwnStats(x) } : {}),
  }
}

/** Detalle ampliado: solo del participante dueño de la fila, nunca de los otros nueve jugadores. */
function toOwnStats(x: UnknownRecord): OwnPlayerStats {
  return {
    champLevel: nullableNum(x.champLevel),
    goldEarned: nullableNum(x.goldEarned),
    totalDamageDealt: nullableNum(x.totalDamageDealt),
    damageSelfMitigated: nullableNum(x.damageSelfMitigated),
    damageDealtToObjectives: nullableNum(x.damageDealtToObjectives),
    damageDealtToTurrets: nullableNum(x.damageDealtToTurrets),
    totalHealsOnTeammates: nullableNum(x.totalHealsOnTeammates),
    totalDamageShieldedOnTeammates: nullableNum(x.totalDamageShieldedOnTeammates),
    timeCCingOthers: nullableNum(x.timeCCingOthers),
    wardsPlaced: nullableNum(x.wardsPlaced),
    wardsKilled: nullableNum(x.wardsKilled),
    detectorWardsPlaced: nullableNum(x.detectorWardsPlaced),
    pentaKills: nullableNum(x.pentaKills),
    items: [x.item0, x.item1, x.item2, x.item3, x.item4, x.item5, x.item6].map(nullableNum),
  }
}

/** Riot informa `wasAfk` como booleano o 0/1. */
function flag(v: unknown): boolean | null {
  return typeof v === "boolean" ? v : isNum(v) ? v > 0 : null
}

/** `list` son los diez jugadores de la partida; `own`, el participante. */
export function toEndContext(list: UnknownRecord[], own: UnknownRecord): MatchEndContext {
  const mates = list.filter((x) => x !== own && x.teamId === own.teamId).map((x) => flag(x.wasAfk))
  return {
    surrender: flag(own.gameEndedInSurrender),
    earlySurrender: flag(own.gameEndedInEarlySurrender),
    ownAfk: flag(own.wasAfk),
    teammateAfk: mates.includes(true) ? true : mates.length === 0 || mates.includes(null) ? null : false,
    teamGriefEnd: flag(own.teamIGNBSurrendered),
    ownGriefEnd: flag(own.causedGameEndFromIGNBSurrender),
  }
}

/** Fila ya guardada cuyas estadísticas se quieren completar. */
export interface StoredMatchIdentity {
  match_id: string
  champion_name: string
  team_id: number
  game_start_timestamp: string | number
  participants_json: StoredTeamMember[]
}

/**
 * Recuperación: agrega `stats` a los diez jugadores YA guardados en la fila y cómo terminó la partida. Devuelve `null`
 * si el detalle no corresponde exactamente a esa partida (mismo id, inicio y diez campeones por equipo).
 */
export function mergeStoredStats(raw: unknown, row: StoredMatchIdentity): { members: StoredTeamMember[]; endContext: MatchEndContext } | null {
  if (!isRecord(raw) || !isRecord(raw.metadata) || !isRecord(raw.info) || !Array.isArray(raw.info.participants)) return null
  if (raw.metadata.matchId !== row.match_id || raw.info.gameStartTimestamp !== Number(row.game_start_timestamp)) return null
  const list = raw.info.participants.filter(isRecord)
  const members = Array.isArray(row.participants_json) ? row.participants_json : []
  if (list.length !== 10 || members.length !== 10) return null
  const merged: StoredTeamMember[] = []
  for (const m of members) {
    const found = list.find((x) => x.championName === m.championName && x.teamId === m.teamId)
    if (!found) return null
    merged.push({ ...m, stats: toStoredStats(found, m.championName === row.champion_name && m.teamId === row.team_id) })
  }
  const own = list.find((x) => x.championName === row.champion_name && x.teamId === row.team_id)
  return own ? { members: merged, endContext: toEndContext(list, own) } : null
}

/**
 * Valida el detalle de match-v5 antes de insertarlo. No confía en la forma de la
 * respuesta: cualquier campo obligatorio ausente o con tipo incorrecto rechaza la partida.
 */
export function validateMatchDetail(
  raw: unknown,
  expectedMatchId: string,
  puuid: string,
  cfg: EventConfig,
): MatchValidationResult {
  if (!isRecord(raw) || !isRecord(raw.metadata) || !isRecord(raw.info)) {
    return { ok: false, reason: "invalid_structure" }
  }
  const matchId = raw.metadata.matchId
  const info = raw.info
  if (typeof matchId !== "string" || matchId !== expectedMatchId) {
    return { ok: false, reason: "invalid_structure" }
  }
  if (!isNum(info.gameStartTimestamp) || !isNum(info.gameDuration) || !Array.isArray(info.participants)) {
    return { ok: false, reason: "invalid_structure" }
  }
  if (info.queueId !== SOLOQ_QUEUE_ID) {
    return { ok: false, reason: "wrong_queue" }
  }
  const ts = info.gameStartTimestamp
  if (ts < cfg.start.getTime() || ts >= cfg.end.getTime()) {
    return { ok: false, reason: "out_of_window" }
  }

  const participants = info.participants.filter(isRecord)
  const pt = participants.find((x) => x.puuid === puuid)
  if (!pt) return { ok: false, reason: "participant_missing" }

  if (
    typeof pt.championName !== "string" || pt.championName.length === 0 ||
    typeof pt.win !== "boolean" ||
    !isNum(pt.kills) || !isNum(pt.deaths) || !isNum(pt.assists) || !isNum(pt.teamId)
  ) {
    return { ok: false, reason: "invalid_structure" }
  }

  const challenges = isRecord(pt.challenges) ? pt.challenges : {}
  const perks = isRecord(pt.perks) ? pt.perks : {}
  const styles = Array.isArray(perks.styles) ? perks.styles : []
  const firstStyle = isRecord(styles[0]) ? styles[0] : {}
  const selections = Array.isArray(firstStyle.selections) ? firstStyle.selections : []
  const keystone = isRecord(selections[0]) ? nullableNum(selections[0].perk) : null

  const row: ValidatedMatchRow = {
    matchId,
    gameStartTimestamp: ts,
    gameDuration: info.gameDuration,
    championName: pt.championName,
    win: pt.win,
    kills: pt.kills,
    deaths: pt.deaths,
    assists: pt.assists,
    teamId: pt.teamId,
    teamPosition: str(pt.teamPosition),
    totalMinionsKilled: optNum(pt.totalMinionsKilled, 0),
    killParticipation: nullableNum(challenges.killParticipation),
    damagePerMinute: nullableNum(challenges.damagePerMinute),
    keystoneId: keystone,
    items: [
      optNum(pt.item0, 0), optNum(pt.item1, 0), optNum(pt.item2, 0),
      optNum(pt.item3, 0), optNum(pt.item4, 0), optNum(pt.item5, 0),
    ],
    endContext: toEndContext(participants, pt),
    participantsJson: participants.map((x) => ({
      puuid: str(x.puuid),
      championName: str(x.championName),
      teamId: optNum(x.teamId, 0),
      name: str(x.riotIdGameName) || str(x.summonerName),
      stats: toStoredStats(x, x === pt),
    })),
  }
  return { ok: true, row }
}

export type IngestWindow =
  | { phase: "before"; window: null }
  | { phase: Exclude<EventPhase, "before">; window: { startTime: number; endTime: number } }

/**
 * Ventana (epoch segundos) para match-v5 `ids`: startTime = inicio del evento,
 * endTime = min(ahora, fin del evento). Antes del inicio no hay ventana (no se llama a Riot).
 * Riot trata los filtros por segundos; el límite exclusivo real se aplica después con
 * `validateMatchDetail` (gameStartTimestamp < END).
 */
export function computeIngestWindow(nowMs: number, cfg: EventConfig): IngestWindow {
  const phase = getEventPhase(nowMs, cfg)
  if (phase === "before") return { phase, window: null }
  const startTime = Math.floor(cfg.start.getTime() / 1000)
  const endTime = Math.floor(Math.min(nowMs, cfg.end.getTime()) / 1000)
  return { phase, window: { startTime, endTime } }
}

/** Parte numérica del matchId (p. ej. LA2_1234567 → 1234567). Crece con el tiempo. */
function matchSequence(matchId: string): number {
  const n = Number(matchId.slice(matchId.lastIndexOf("_") + 1))
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER
}

/** Ordena de más antigua a más reciente para garantizar progreso entre ejecuciones. */
export function sortMatchIdsOldestFirst(ids: string[]): string[] {
  return [...ids].sort((a, b) => matchSequence(a) - matchSequence(b) || a.localeCompare(b))
}

/** Ids que aún no están guardados, sin cortar en el primer existente (evita huecos). */
export function missingMatchIds(listed: string[], existing: Set<string>): string[] {
  return listed.filter((id) => !existing.has(id))
}

export function isValidMatchIdList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string" && /^[A-Z0-9]+_\d+$/.test(x))
}
