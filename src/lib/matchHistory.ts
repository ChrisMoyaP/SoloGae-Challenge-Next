import sql from "@/lib/db"
import type { EventConfig } from "@/constants/events"
import { toTeamMembers, type StoredTeamMember } from "@/lib/publicDto"
import { evaluateMatch, type ScorePlayer } from "@/lib/soloScore"
import { isExcusedLoss, isOwnRemake } from "@/lib/matchRules"
import type { MatchEndContext } from "@/types/Ingest"
import type { MatchPerformance } from "@/types/Performance"
import type { MatchSummary, MatchTeamMember, PlayerMatchesPage } from "@/types/MatchSummary"

/**
 * Fuente única del historial de partidas (Ranking, Historial y Resumen del perfil): siempre
 * `match_participants` en Neon, nunca Riot. Un dato que no está guardado se entrega como `null`
 * (desconocido), distinto de 0.
 *
 * Las estadísticas de los diez jugadores (y las ampliadas del participante) están en `participants_json[].stats`,
 * que la ingesta guarda desde diciembre de 2026; las partidas anteriores no las tienen.
 */
export interface StoredMatchRow {
  match_id: string
  game_start_timestamp: string | number
  game_duration: number
  champion_name: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  team_id?: number | null
  team_position: string | null
  total_minions_killed: number
  kill_participation: number | null
  damage_per_minute: number | null
  keystone_id: number | null
  item0: number | null; item1: number | null; item2: number | null
  item3: number | null; item4: number | null; item5: number | null
  end_context?: MatchEndContext | null
  participants_json: StoredTeamMember[] | string | null
}

const MATCH_PLAYERS = 10

function parseMembers(raw: StoredMatchRow["participants_json"]): StoredTeamMember[] {
  let list: unknown = raw
  if (typeof raw === "string") {
    try { list = JSON.parse(raw) } catch { list = [] }
  }
  return Array.isArray(list) ? (list as StoredTeamMember[]) : []
}

const known = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)

/** Máximo de la partida, solo si se conoce el valor de los diez jugadores (si no, no hay referencia válida). */
function matchMax(members: StoredTeamMember[], pick: (m: StoredTeamMember) => number | null | undefined): number | null {
  const values = members.map((m) => known(pick(m)))
  if (values.length !== MATCH_PLAYERS || values.some((v) => v === null)) return null
  const max = Math.max(...(values as number[]))
  return max > 0 ? max : null
}

/** Súbditos + monstruos de jungla; `null` si falta alguno de los dos. */
export function totalCs(minions: number | null | undefined, neutral: number | null | undefined): number | null {
  const a = known(minions)
  const b = known(neutral)
  return a === null || b === null ? null : a + b
}

export function toScorePlayer({ teamId, stats: s }: StoredTeamMember): ScorePlayer {
  return {
    teamId, role: s?.teamPosition ?? null, kills: known(s?.kills), deaths: known(s?.deaths), assists: known(s?.assists),
    cs: totalCs(s?.totalMinionsKilled, s?.neutralMinionsKilled), damageToChampions: known(s?.totalDamageDealtToChampions), visionScore: known(s?.visionScore),
  }
}

/**
 * SoloGae Score del participante y comparativa de los diez jugadores, de una misma evaluación. Se calcula al leer
 * (aritmética sobre la fila ya cargada) y queda en la caché de la ruta: no hay consultas extra ni notas guardadas que recalcular si cambia la fórmula.
 */
function evaluateRow(m: StoredMatchRow, members: StoredTeamMember[], ownIndex: number): { performance: MatchPerformance; participants: MatchTeamMember[] } {
  const players = members.map(toScorePlayer)
  const own = players[ownIndex]
  // Datos propios de la fila (partidas sin estadísticas ampliadas).
  const minutes = m.game_duration > 0 ? m.game_duration / 60 : null
  const dpm = known(m.damage_per_minute)
  const fromRow: ScorePlayer = {
    teamId: own?.teamId ?? m.team_id ?? 0, role: m.team_position, kills: m.kills, deaths: m.deaths, assists: m.assists,
    cs: own?.cs ?? null, damageToChampions: own?.damageToChampions ?? (dpm !== null && minutes ? dpm * minutes : null),
    visionScore: own?.visionScore ?? null, killParticipation: known(m.kill_participation),
  }
  if (!own) {
    return {
      performance: evaluateMatch([fromRow], m.game_duration, null)[0],
      participants: toTeamMembers(members, players, evaluateMatch(players, m.game_duration, null), ownIndex),
    }
  }
  players[ownIndex] = fromRow
  const losingTeamId = m.win ? players.find((p) => p.teamId !== own.teamId)?.teamId ?? null : own.teamId
  const performances = evaluateMatch(players, m.game_duration, losingTeamId)
  return { performance: performances[ownIndex], participants: toTeamMembers(members, players, performances, ownIndex) }
}

export function toMatchSummary(m: StoredMatchRow): MatchSummary {
  const members = parseMembers(m.participants_json)
  // En SoloQ no se repiten campeones: identifica al jugador sin depender del PUUID (cambia con la clave de API).
  const ownIndex = members.findIndex((p) => p.championName === m.champion_name && (m.team_id == null || p.teamId === m.team_id))
  const own = members[ownIndex]?.stats
  const minutes = m.game_duration > 0 ? m.game_duration / 60 : null
  const exactDamage = known(own?.totalDamageDealtToChampions)
  const dpm = known(m.damage_per_minute) ?? (exactDamage !== null && minutes ? exactDamage / minutes : null)
  // Partidas antiguas: el total se recupera del daño por minuto guardado (aproximado por el redondeo de la duración).
  const estimated = exactDamage === null && dpm !== null && minutes !== null

  return {
    matchId: m.match_id,
    win: m.win,
    ownRemake: isOwnRemake(m.game_duration, m.end_context),
    excusedLoss: isExcusedLoss(m.win, m.game_duration, m.end_context),
    championName: m.champion_name,
    kills: m.kills,
    deaths: m.deaths,
    assists: m.assists,
    duration: m.game_duration,
    teamPosition: m.team_position ?? "",
    totalMinionsKilled: m.total_minions_killed,
    neutralMinionsKilled: known(own?.neutralMinionsKilled),
    item0: m.item0 ?? 0, item1: m.item1 ?? 0, item2: m.item2 ?? 0,
    item3: m.item3 ?? 0, item4: m.item4 ?? 0, item5: m.item5 ?? 0,
    item6: known(own?.own?.items?.[6]) ?? undefined,
    killParticipation: m.kill_participation,
    damagePerMinute: dpm,
    damageToChampions: estimated ? Math.round(dpm! * minutes!) : exactDamage,
    damageToChampionsEstimated: estimated,
    damageTotal: known(own?.own?.totalDamageDealt),
    damageTaken: known(own?.totalDamageTaken),
    maxDamageToChampions: matchMax(members, (p) => p.stats?.totalDamageDealtToChampions),
    maxDamageTaken: matchMax(members, (p) => p.stats?.totalDamageTaken),
    wardsPlaced: known(own?.own?.wardsPlaced),
    wardsKilled: known(own?.own?.wardsKilled),
    visionScore: known(own?.visionScore),
    keystoneId: m.keystone_id,
    gameStartTimestamp: Number(m.game_start_timestamp),
    ...evaluateRow(m, members, ownIndex),
  }
}

export async function findParticipantId(gameName: string, tagLine: string): Promise<string | null> {
  const rows = (await sql`
    SELECT id FROM participants
    WHERE LOWER(game_name) = LOWER(${gameName}) AND LOWER(tag_line) = LOWER(${tagLine})
    LIMIT 1
  `) as { id: string }[]
  return rows[0]?.id ?? null
}

/** Partidas del periodo [inicio, fin), de la más reciente a la más antigua (desempate estable por match_id). */
export async function loadMatches(participantId: string, cfg: EventConfig, offset: number, limit: number): Promise<MatchSummary[]> {
  const rows = (await sql`
    SELECT match_id, game_start_timestamp, game_duration, champion_name, win, kills, deaths, assists,
           team_id, team_position, total_minions_killed, kill_participation, damage_per_minute, keystone_id,
           item0, item1, item2, item3, item4, item5, end_context, participants_json
    FROM match_participants
    WHERE participant_id = ${participantId}
      AND game_start_timestamp >= ${cfg.start.getTime()}
      AND game_start_timestamp < ${cfg.end.getTime()}
    ORDER BY game_start_timestamp DESC, match_id DESC
    LIMIT ${limit} OFFSET ${offset}
  `) as StoredMatchRow[]
  return rows.map(toMatchSummary)
}

/** Campeones más jugados en todo el torneo (sin remakes, mismo umbral que el resto de las estadísticas). */
export async function loadTopChampions(participantId: string, cfg: EventConfig, limit: number): Promise<{ name: string; games: number; wins: number }[]> {
  return (await sql`
    SELECT champion_name AS name, COUNT(*)::int AS games, SUM(CASE WHEN win THEN 1 ELSE 0 END)::int AS wins
    FROM match_participants
    WHERE participant_id = ${participantId}
      AND game_start_timestamp >= ${cfg.start.getTime()}
      AND game_start_timestamp < ${cfg.end.getTime()}
      AND (game_duration IS NULL OR game_duration >= 300)
    GROUP BY champion_name
    ORDER BY games DESC, wins DESC, name
    LIMIT ${limit}
  `) as { name: string; games: number; wins: number }[]
}

export async function loadMatchesPage(participantId: string, cfg: EventConfig, offset: number, limit: number): Promise<PlayerMatchesPage> {
  const [matches, totals] = await Promise.all([
    loadMatches(participantId, cfg, offset, limit),
    sql`
      SELECT COUNT(*)::int AS total
      FROM match_participants
      WHERE participant_id = ${participantId}
        AND game_start_timestamp >= ${cfg.start.getTime()}
        AND game_start_timestamp < ${cfg.end.getTime()}
    ` as unknown as Promise<{ total: number }[]>,
  ])
  const total = Number(totals[0]?.total ?? 0)
  return { matches, total, offset, limit, hasMore: offset + matches.length < total }
}
