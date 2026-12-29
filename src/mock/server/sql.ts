import type { MockMatchRow, MockParticipant, MockSnapshot } from "../../../mocks/types"
import { calcRankValue } from "@/utils/calcRankValue"
import {
  insertImportedParticipant, liveRank, simNow, visibleMatches, visibleSnapshots, world, type MockWorld,
} from "./store"
import { mockSyncFor } from "./syncStates"
import { toStoredStats } from "@/lib/ingest/matchDetail"
import { leagueEntries, matchDetail, mockPentaKills, splitMockCs } from "./fetchInterceptor"
import { isDemoMode } from "@/mock/guard"
import { toEventDateString } from "@/constants/events"

/**
 * RF-84 — Sustituto de `sql` (Neon) para el modo simulación.
 *
 * Reconoce cada consulta que hace la aplicación por su texto normalizado y devuelve las filas
 * calculadas en memoria a partir de los datos ficticios, con los mismos tipos que entrega Neon
 * (BIGINT como texto, JSONB como objeto, `::int`/`::float` como número, `->>` como texto).
 * Toda la lógica de negocio sigue en las rutas reales: aquí solo se filtra, agrupa y ordena.
 * Una consulta desconocida lanza un error: nunca se envía nada a una base de datos.
 */
type Row = Record<string, unknown>
type Values = unknown[]

export class MockSqlError extends Error {}

export function normalizeSql(strings: readonly string[]): string {
  return strings.join("?").replace(/\s+/g, " ").trim()
}

// ─────────────────────────────── Ayudas ───────────────────────────────

const num = (v: unknown) => Number(v)
const str = (v: unknown) => String(v ?? "")
const lower = (v: unknown) => str(v).toLowerCase()
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
const sum = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) : null)

function byId(w: MockWorld) {
  return new Map(w.participants.map((p) => [p.id, p]))
}

function activeParticipants(w: MockWorld) {
  return [...w.participants].filter((p) => p.active).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/**
 * RF-76 — Condición SQL de partidas válidas (sin remakes, igual que `REMAKE_SQL_CONDITION`).
 * Si la consulta la incluye, el emulador aplica el mismo filtro que aplicaría Postgres.
 */
const REMAKE_FILTER = /\((mp\.)?game_duration IS NULL OR (mp\.)?game_duration >= (\d+)\)/
let remakeMinSeconds: number | null = null

/** Partidas visibles de participantes activos dentro de [startMs, endMs). */
function windowMatches(w: MockWorld, startMs: unknown, endMs: unknown): { m: MockMatchRow; p: MockParticipant }[] {
  const ps = byId(w)
  const lo = num(startMs)
  const hi = num(endMs)
  const out: { m: MockMatchRow; p: MockParticipant }[] = []
  for (const m of visibleMatches(w)) {
    const p = ps.get(m.participantId)
    if (!p?.active) continue
    if (remakeMinSeconds !== null && m.gameDuration !== null && m.gameDuration < remakeMinSeconds) continue
    if (m.gameStartTimestamp >= lo && m.gameStartTimestamp < hi) out.push({ m, p })
  }
  return out
}

function snapshotRows(w: MockWorld, from: unknown, to: unknown, onlyActive = true) {
  const ps = byId(w)
  const lo = str(from)
  const hi = str(to)
  const out: { s: MockSnapshot; p: MockParticipant; rankValue: number }[] = []
  for (const s of visibleSnapshots(w)) {
    const p = ps.get(s.participantId)
    if (!p || (onlyActive && !p.active)) continue
    if (s.date >= lo && s.date <= hi) out.push({ s, p, rankValue: calcRankValue(s.tier, s.rank, s.lp) })
  }
  return out
}

const asc = <T,>(key: (x: T) => number | string) => (a: T, b: T) => {
  const ka = key(a)
  const kb = key(b)
  return ka < kb ? -1 : ka > kb ? 1 : 0
}

const riotIdMatch = (p: MockParticipant, gameName: unknown, tagLine: unknown) =>
  p.gameName.toLowerCase() === lower(gameName) && p.tagLine.toLowerCase() === lower(tagLine)

/** participants_json como lo guarda la ingesta: estadísticas de los diez y detalle ampliado solo del propio. */
function storedMembers(m: MockMatchRow) {
  const stats = new Map(matchDetail(m.matchId)?.info.participants.map((p) => [p.puuid, p]))
  return m.participants.map((p) => {
    const raw = stats.get(p.puuid)
    return raw ? { ...p, stats: toStoredStats(raw, p.championName === m.championName && p.teamId === m.teamId) } : p
  })
}

function matchColumns(m: MockMatchRow): Row {
  return {
    match_id: m.matchId,
    game_start_timestamp: String(m.gameStartTimestamp),
    game_duration: m.gameDuration,
    champion_name: m.championName,
    win: m.win,
    kills: m.kills,
    deaths: m.deaths,
    assists: m.assists,
    team_id: m.teamId,
    team_position: m.teamPosition,
    total_minions_killed: splitMockCs(m).totalMinionsKilled,
    kill_participation: m.killParticipation,
    damage_per_minute: m.damagePerMinute,
    keystone_id: m.keystoneId,
    item0: m.items[0], item1: m.items[1], item2: m.items[2],
    item3: m.items[3], item4: m.items[4], item5: m.items[5],
    participants_json: storedMembers(m),
  }
}

function countWins(ms: MockMatchRow[]) {
  return { games: ms.length, wins: ms.filter((m) => m.win).length }
}

// ─────────────────────────────── Consultas ───────────────────────────────

interface Handler {
  name: string
  test: (q: string) => boolean
  run: (w: MockWorld, v: Values) => Row[]
}

const has = (...parts: string[]) => (q: string) => parts.every((p) => q.includes(p))

const HANDLERS: Handler[] = [
  // ── Ciclo 9: estado guardado por los trabajos (rango/LP y "en partida"). En la simulación el rango sale
  //    del mundo ficticio (mismo valor que antes servía league-v4 simulado) y nadie figura en partida.
  {
    name: "live-status-lectura",
    test: has("LEFT JOIN participant_live_status ls ON ls.participant_id = p.id"),
    run: (w) => activeParticipants(w).map((p) => {
      const solo = leagueEntries(p)[0]
      return {
        id: p.id, game_name: p.gameName, tag_line: p.tagLine, puuid: p.puuid,
        tier: solo?.tier ?? null, rank: solo?.rank ?? null, lp: solo?.leaguePoints ?? null, wins: solo?.wins ?? null, losses: solo?.losses ?? null,
        rank_checked_at: new Date(simNow()).toISOString(), in_game: false, game: null, live_checked_at: null,
        snap_tier: null, snap_rank: null, snap_lp: null,
      }
    }),
  },
  {
    // La ingesta simulada conserva el modo anterior (sin detección en vivo): la tabla "no existe".
    name: "live-status-ingesta",
    test: has("FROM participant_live_status"),
    run: () => { throw Object.assign(new MockSqlError("participant_live_status no existe en la simulación"), { code: "42P01" }) },
  },
  // ── Ciclo 7: ingesta simulada (pnpm dev:mock, panel → Trabajos programados) con la lógica real de
  //    runIngestion. Las partidas "guardadas" van a memoria (w.ingested) y no alteran los datos
  //    mostrados. En DEMO siguen bloqueadas (solo lectura).
  {
    name: "ingesta-participantes",
    test: has("SELECT p.id, p.alias, p.game_name, p.tag_line, p.puuid, to_jsonb(p) ->> 'region' AS region, m.last_ts FROM participants p LEFT JOIN LATERAL"),
    run: (w) => {
      const last = new Map<string, number>()
      for (const m of visibleMatches(w)) last.set(m.participantId, Math.max(last.get(m.participantId) ?? 0, m.gameStartTimestamp))
      return activeParticipants(w)
        .map((p, i) => ({ p, i, ts: last.get(p.id) ?? null }))
        .sort((a, b) => (a.ts === null ? -1 : b.ts === null ? 1 : a.ts - b.ts) || a.i - b.i)
        .map(({ p, ts }) => ({ id: p.id, alias: p.alias, game_name: p.gameName, tag_line: p.tagLine, puuid: p.puuid, region: p.region, last_ts: ts }))
    },
  },
  {
    name: "ingesta-existentes",
    test: (q) => q === "SELECT match_id FROM match_participants WHERE participant_id = ?",
    run: (w, v) => {
      const pid = str(v[0])
      const ids = new Set(visibleMatches(w).filter((m) => m.participantId === pid).map((m) => m.matchId))
      for (const key of w.ingested) if (key.endsWith(`|${pid}`)) ids.add(key.slice(0, key.length - pid.length - 1))
      return [...ids].map((match_id) => ({ match_id }))
    },
  },
  {
    name: "ingesta-insert",
    test: (q) => !isDemoMode() && q.startsWith("INSERT INTO match_participants"),
    run: (w, v) => {
      const key = `${str(v[0])}|${str(v[1])}`
      const visible = visibleMatches(w).some((m) => m.matchId === str(v[0]) && m.participantId === str(v[1]))
      if (visible || w.ingested.has(key)) return []
      w.ingested.add(key)
      return [{ match_id: str(v[0]) }]
    },
  },
  {
    name: "ingesta-sincronizacion",
    test: (q) => !isDemoMode() && (q.startsWith("INSERT INTO participant_sync_status") || q.startsWith("UPDATE participant_sync_status s SET pending_matches")),
    run: () => [],
  },

  // ── Escrituras y procesos reales: bloqueados en simulación.
  {
    name: "bloqueo-escritura",
    test: (q) =>
      /^(CREATE|ALTER|DROP|TRUNCATE|DELETE)\b/i.test(q) ||
      q.startsWith("UPDATE participants SET puuid") ||
      q.startsWith("INSERT INTO rank_snapshots") ||
      q.startsWith("INSERT INTO match_participants") ||
      q.startsWith("INSERT INTO prize_draws") ||
      q.startsWith("INSERT INTO participant_sanctions") ||
      q.startsWith("INSERT INTO participant_sync_status"),
    run: () => {
      throw new MockSqlError("Operación de escritura bloqueada en el modo simulación (usa el panel de simulación).")
    },
  },

  // ── Importador CSV (RF-62): las inserciones van a la copia en memoria.
  {
    name: "import-existentes",
    test: has("SELECT LOWER(game_name) AS game_name, LOWER(tag_line) AS tag_line, puuid FROM participants"),
    run: (w) => w.participants.map((p) => ({ game_name: p.gameName.toLowerCase(), tag_line: p.tagLine.toLowerCase(), puuid: p.puuid })),
  },
  {
    name: "import-columna-region",
    test: has("FROM information_schema.columns", "column_name = 'region'"),
    run: () => [{ present: 1 }],
  },
  {
    name: "import-insert-stream",
    test: has("INSERT INTO participants (game_name, tag_line, alias, stream_url, active, region, puuid)"),
    run: (_w, v) => {
      const streamUrl = v[3] == null ? null : str(v[3])
      const twitch = streamUrl?.match(/^https:\/\/www\.twitch\.tv\/([a-z0-9_]+)$/)?.[1] ?? null
      const id = insertImportedParticipant({
        gameName: str(v[0]), tagLine: str(v[1]), alias: str(v[2]),
        twitchUsername: twitch, streamUrl,
        active: Boolean(v[4]), region: str(v[5]), puuid: v[6] == null ? null : str(v[6]),
      })
      return id ? [{ id }] : []
    },
  },
  {
    name: "import-insert",
    test: has("INSERT INTO participants (game_name, tag_line, alias, twitch_username, active, region, puuid)"),
    run: (_w, v) => {
      const id = insertImportedParticipant({
        gameName: str(v[0]), tagLine: str(v[1]), alias: str(v[2]),
        twitchUsername: v[3] == null ? null : str(v[3]), active: Boolean(v[4]), region: str(v[5]),
        puuid: v[6] == null ? null : str(v[6]),
      })
      return id ? [{ id }] : []
    },
  },

  // ── Desafíos (RF-66/67/68/69).
  {
    name: "registros-premios",
    test: has("FROM prize_draws WHERE event_key = ? AND category IN ('constant', 'champion', 'runner_up')"),
    run: (w, v) =>
      w.draws
        .filter((d) => ["constant", "champion", "runner_up"].includes(d.category) && d.eventKey === str(v[0]))
        .map((d) => ({
          category: d.category, candidates: d.candidates, winner_game_name: d.winnerGameName,
          winner_tag_line: d.winnerTagLine, method: d.method, verification: d.verification, drawn_at: d.drawnAt,
        })),
  },
  {
    name: "desafios",
    test: has("to_jsonb(p) ->> 'prize_eligible' AS prize_eligible", "LEFT JOIN match_participants mp"),
    run: (w, v) => {
      const inWindow = windowMatches(w, v[0], v[1])
      const rows: Row[] = []
      const base = (p: MockParticipant) => ({
        participant_id: p.id, alias: p.alias, game_name: p.gameName, tag_line: p.tagLine, twitch_username: p.twitchUsername,
        region: p.region, competition_status: p.competitionStatus, prize_eligible: p.prizeEligible ? "true" : "false",
      })
      const withMatches = new Set(inWindow.map((x) => x.p.id))
      for (const p of activeParticipants(w)) {
        if (!withMatches.has(p.id)) {
          rows.push({ ...base(p), match_id: null, game_start_timestamp: null, game_duration: null, champion_name: null, win: null, kills: null, deaths: null, assists: null })
        }
      }
      for (const { m, p } of inWindow.sort(asc((x) => x.m.gameStartTimestamp))) {
        rows.push({
          ...base(p), match_id: m.matchId, game_start_timestamp: String(m.gameStartTimestamp), game_duration: m.gameDuration,
          champion_name: m.championName, win: m.win, kills: m.kills, deaths: m.deaths, assists: m.assists,
        })
      }
      return rows
    },
  },
  {
    name: "coincidencias",
    test: has("SELECT mp.match_id, p.alias, mp.champion_name, mp.team_id"),
    run: (w, v) =>
      windowMatches(w, v[0], v[1])
        .sort(asc((x) => -x.m.gameStartTimestamp))
        .map(({ m, p }) => ({
          match_id: m.matchId, alias: p.alias, champion_name: m.championName, team_id: m.teamId, win: m.win,
          kills: m.kills, deaths: m.deaths, assists: m.assists, game_duration: m.gameDuration,
          game_start_timestamp: String(m.gameStartTimestamp),
        })),
  },

  // ── Suspensiones (RF-123): solo periodos, nunca el motivo.
  {
    name: "suspensiones",
    test: has("SELECT participant_id, starts_at, ends_at FROM participant_sanctions WHERE kind = 'suspension' AND starts_at IS NOT NULL"),
    run: (w) =>
      w.sanctions
        .filter((s) => s.kind === "suspension" && s.startsAt)
        .map((s) => ({ participant_id: s.participantId, starts_at: s.startsAt, ends_at: s.endsAt })),
  },
  // ── Sincronización individual (RF-75): estados simulados reproducibles.
  {
    name: "sincronizacion-participante",
    test: has("FROM participant_sync_status WHERE participant_id = ?"),
    run: (w, v) => {
      const p = w.participants.find((x) => x.id === str(v[0]))
      const row = p ? mockSyncFor(p, w) : null
      return row ? [{ attempt_ms: String(row.attemptMs), success_ms: row.successMs === null ? null : String(row.successMs), last_error: row.error }] : []
    },
  },

  // ── Participantes.
  {
    name: "leaderboard-participantes",
    test: has(`COALESCE(to_jsonb(participants) ->> 'twitch_username', substring(to_jsonb(participants) ->> 'stream_url' from '^https://www\\.twitch\\.tv/([a-z0-9_]+)$'), '') AS twitch, puuid, to_jsonb(participants) ->> 'region' AS region, to_jsonb(participants) ->> 'competition_status' AS competition_status, to_jsonb(participants) ->> 'prize_eligible' AS prize_eligible, to_jsonb(participants) ->> 'stream_url' AS stream_url FROM participants WHERE active = true`),
    run: (w) => activeParticipants(w).map((p) => ({ id: p.id, gameName: p.gameName, tagLine: p.tagLine, alias: p.alias, twitch: p.twitchUsername ?? "", puuid: p.puuid, region: p.region, competition_status: p.competitionStatus, prize_eligible: p.prizeEligible ? "true" : "false", stream_url: p.streamUrl ?? null })),
  },
  {
    name: "participantes",
    test: has(`COALESCE(to_jsonb(participants) ->> 'twitch_username', substring(to_jsonb(participants) ->> 'stream_url' from '^https://www\\.twitch\\.tv/([a-z0-9_]+)$'), '') AS twitch FROM participants WHERE active = true ORDER BY created_at ASC`),
    run: (w) => activeParticipants(w).map((p) => ({ gameName: p.gameName, tagLine: p.tagLine, alias: p.alias, twitch: p.twitchUsername ?? "" })),
  },
  {
    name: "participantes-riot",
    test: (q) => /^SELECT (p\.alias, )?p\.game_name, p\.tag_line, p\.puuid, to_jsonb\(p\) ->> 'region' AS region FROM participants p WHERE p\.active = true$/.test(q),
    run: (w) => activeParticipants(w).map((p) => ({ alias: p.alias, game_name: p.gameName, tag_line: p.tagLine, puuid: p.puuid, region: p.region })),
  },
  {
    name: "streams-participantes",
    test: has("SELECT alias, game_name, tag_line, to_jsonb(participants) ->> 'twitch_username' AS twitch_username, to_jsonb(participants) ->> 'stream_url' AS stream_url, to_jsonb(participants) ->> 'competition_status' AS competition_status FROM participants WHERE active = true"),
    run: (w) =>
      activeParticipants(w).map((p) => ({
        alias: p.alias, game_name: p.gameName, tag_line: p.tagLine, twitch_username: p.twitchUsername,
        stream_url: p.streamUrl ?? null, competition_status: p.competitionStatus,
      })),
  },

  {
    name: "participante-lookup",
    test: has("SELECT p.alias, to_jsonb(p) ->> 'twitch_username' AS twitch_username, to_jsonb(p) ->> 'region' AS region, p.puuid, to_jsonb(p) ->> 'stream_url' AS stream_url FROM participants p WHERE LOWER(game_name) = LOWER(?)"),
    run: (w, v) => w.participants.filter((p) => riotIdMatch(p, v[0], v[1])).slice(0, 1).map((p) => ({ alias: p.alias, twitch_username: p.twitchUsername, region: p.region, puuid: p.puuid, stream_url: p.streamUrl ?? null })),
  },
  {
    name: "historial-id",
    test: has("SELECT id FROM participants WHERE LOWER(game_name) = LOWER(?)"),
    run: (w, v) => w.participants.filter((p) => riotIdMatch(p, v[0], v[1])).slice(0, 1).map((p) => ({ id: p.id })),
  },

  // ── Snapshots.
  {
    // RF-01 (ciclo 10): rango que tenía cada participante hace 24 h (o al inicio del torneo).
    name: "tendencia-capturas",
    test: has("SELECT DISTINCT ON (c.participant_id) c.participant_id, c.rank_value, c.captured_at FROM rank_snapshot_captures c"),
    run: (w, v) => {
      const at = Math.max(Date.parse(str(v[3])), Date.parse(str(v[1])))
      if (at >= Date.parse(str(v[2]))) return []
      return activeParticipants(w).flatMap((p) => {
        const r = liveRank(p, w, at)
        return r ? [{ participant_id: p.id, rank_value: calcRankValue(r.tier, r.rank, r.lp), captured_at: new Date(at).toISOString() }] : []
      })
    },
  },
  {
    name: "snapshots-hoy",
    test: has("SELECT p.game_name, p.tag_line, rs.rank_value FROM rank_snapshots rs", "rs.snapshot_date = ?::date"),
    run: (w, v) => snapshotRows(w, v[0], v[0]).map(({ p, rankValue }) => ({ game_name: p.gameName, tag_line: p.tagLine, rank_value: rankValue })),
  },
  {
    name: "snapshots-rango-leaderboard",
    test: has("SELECT p.game_name, p.tag_line, rs.rank_value FROM rank_snapshots rs", "rs.snapshot_date >= ?::date AND rs.snapshot_date <= ?::date ORDER BY rs.snapshot_date ASC"),
    run: (w, v) =>
      snapshotRows(w, v[0], v[1]).sort(asc((x) => x.s.date)).map(({ p, rankValue }) => ({ game_name: p.gameName, tag_line: p.tagLine, rank_value: rankValue })),
  },
  {
    name: "snapshots-insights",
    test: has("SELECT p.game_name, p.tag_line, rs.snapshot_date::text, rs.rank_value"),
    run: (w, v) =>
      snapshotRows(w, v[0], v[1]).sort(asc((x) => x.s.date)).map(({ s, p, rankValue }) => ({ game_name: p.gameName, tag_line: p.tagLine, snapshot_date: s.date, rank_value: rankValue })),
  },
  {
    name: "snapshots-alias",
    test: has("SELECT p.alias, rs.snapshot_date::text, rs.tier, rs.rank, rs.lp, rs.rank_value"),
    run: () => [],
  },
  {
    name: "historial-snapshots",
    test: has("SELECT snapshot_date::text, tier, rank, lp, rank_value FROM rank_snapshots WHERE participant_id = ?"),
    run: (w, v) =>
      snapshotRows(w, v[1], v[2], false)
        .filter((x) => x.p.id === str(v[0]))
        .sort(asc((x) => x.s.date))
        .map(({ s, rankValue }) => ({ snapshot_date: s.date, tier: s.tier, rank: s.rank, lp: s.lp, rank_value: rankValue })),
  },
  {
    name: "prediccion-linea-base",
    test: has("SELECT DISTINCT ON (participant_id) participant_id, snapshot_date::text AS snapshot_date, rank_value FROM rank_snapshots"),
    run: (w, v) => {
      // RF-80: la ruta envía la ventana ya calculada (7 días exactos).
      const first = new Map<string, Row>()
      for (const { s, p, rankValue } of snapshotRows(w, v[0], v[1], false).sort(asc((x) => x.s.date))) {
        if (!first.has(p.id)) first.set(p.id, { participant_id: p.id, snapshot_date: s.date, rank_value: rankValue })
      }
      return [...first.values()]
    },
  },

  // ── Partidas.
  {
    // RF-82: totales por participante y posición (GROUP BY).
    name: "leaderboard-por-posicion",
    test: (q) => q.startsWith("SELECT mp.participant_id, mp.team_position, COUNT(*)::int AS games") && q.endsWith("GROUP BY mp.participant_id, mp.team_position"),
    run: (w, v) => {
      const groups = new Map<string, { participant_id: string; team_position: string | null; games: number; wins: number; last_ts: string }>()
      for (const { m } of windowMatches(w, v[0], v[1])) {
        const key = `${m.participantId}|${m.teamPosition ?? ""}`
        const g = groups.get(key) ?? { participant_id: m.participantId, team_position: m.teamPosition ?? null, games: 0, wins: 0, last_ts: "0" }
        g.games++
        if (m.win) g.wins++
        if (m.gameStartTimestamp > Number(g.last_ts)) g.last_ts = String(m.gameStartTimestamp)
        groups.set(key, g)
      }
      return [...groups.values()]
    },
  },
  {
    // RF-82: últimas N partidas por participante (ROW_NUMBER() OVER PARTITION BY).
    name: "leaderboard-recientes",
    test: has("ROW_NUMBER() OVER (PARTITION BY mp.participant_id ORDER BY mp.game_start_timestamp DESC, mp.match_id DESC) AS rn", "WHERE rn <= ?"),
    run: (w, v) => {
      const byP = new Map<string, MockMatchRow[]>()
      for (const { m } of windowMatches(w, v[0], v[1])) byP.set(m.participantId, [...(byP.get(m.participantId) ?? []), m])
      const limit = num(v[2])
      return [...byP.keys()].sort().flatMap((id) =>
        byP
          .get(id)!
          .sort((a, b) => b.gameStartTimestamp - a.gameStartTimestamp || (a.matchId < b.matchId ? 1 : a.matchId > b.matchId ? -1 : 0))
          .slice(0, limit)
          .map((m) => ({ participant_id: id, win: m.win })),
      )
    },
  },
  {
    // Consulta anterior a RF-82 (una fila por partida). Ninguna ruta la usa: se conserva solo para
    // la comparación antes/después de src/mock/server/leaderboardQueries.test.ts.
    name: "leaderboard-partidas-legado",
    test: (q) => q.startsWith("SELECT p.game_name, p.tag_line, mp.team_position, mp.win FROM match_participants mp"),
    run: (w, v) =>
      windowMatches(w, v[0], v[1]).sort(asc((x) => -x.m.gameStartTimestamp)).map(({ m, p }) => ({ game_name: p.gameName, tag_line: p.tagLine, team_position: m.teamPosition, win: m.win })),
  },
  {
    name: "insights-partidas",
    test: (q) => q.startsWith("SELECT p.game_name, p.tag_line, mp.team_position, mp.win, mp.game_start_timestamp FROM match_participants mp"),
    run: (w, v) =>
      windowMatches(w, v[0], v[1])
        .sort(asc((x) => -x.m.gameStartTimestamp))
        .map(({ m, p }) => ({ game_name: p.gameName, tag_line: p.tagLine, team_position: m.teamPosition, win: m.win, game_start_timestamp: String(m.gameStartTimestamp) })),
  },
  {
    name: "detalle-partidas",
    test: has("mp.item5, mp.end_context, mp.participants_json FROM match_participants mp"),
    run: (w, v) =>
      windowMatches(w, v[2], v[3])
        .filter(({ p }) => riotIdMatch(p, v[0], v[1]))
        .sort(asc((x) => -x.m.gameStartTimestamp))
        .slice(0, num(v[4]))
        .map(({ m }) => matchColumns(m)),
  },
  {
    name: "historial-participante-id",
    test: has("SELECT id FROM participants WHERE LOWER(game_name) = LOWER(?) AND LOWER(tag_line) = LOWER(?)"),
    run: (w, v) => w.participants.filter((p) => riotIdMatch(p, v[0], v[1])).slice(0, 1).map((p) => ({ id: p.id })),
  },
  {
    name: "historial-pagina",
    test: has("participants_json FROM match_participants WHERE participant_id = ?", "LIMIT ? OFFSET ?"),
    run: (w, v) =>
      visibleMatches(w)
        .filter((m) => m.participantId === str(v[0]) && m.gameStartTimestamp >= num(v[1]) && m.gameStartTimestamp < num(v[2]))
        .sort((a, b) => b.gameStartTimestamp - a.gameStartTimestamp || b.matchId.localeCompare(a.matchId))
        .slice(num(v[4]), num(v[4]) + num(v[3]))
        .map(matchColumns),
  },
  {
    name: "historial-total",
    test: has("SELECT COUNT(*)::int AS total FROM match_participants WHERE participant_id = ?"),
    run: (w, v) => [{ total: visibleMatches(w).filter((m) => m.participantId === str(v[0]) && m.gameStartTimestamp >= num(v[1]) && m.gameStartTimestamp < num(v[2])).length }],
  },
  {
    name: "detalle-agregado",
    test: has("AVG(mp.kill_participation)::float AS avg_kp"),
    run: (w, v) => {
      const ms = windowMatches(w, v[2], v[3]).filter(({ p }) => riotIdMatch(p, v[0], v[1])).map((x) => x.m)
      const { games, wins } = countWins(ms)
      return [{
        games, wins: games ? wins : null,
        total_kills: sum(ms.map((m) => m.kills)), total_deaths: sum(ms.map((m) => m.deaths)), total_assists: sum(ms.map((m) => m.assists)),
        avg_kills: avg(ms.map((m) => m.kills)), avg_deaths: avg(ms.map((m) => m.deaths)), avg_assists: avg(ms.map((m) => m.assists)),
        avg_kp: avg(ms.map((m) => m.killParticipation)), avg_dpm: avg(ms.map((m) => m.damagePerMinute)),
        avg_cs_per_min: avg(ms.filter((m) => m.gameDuration > 0).map((m) => (m.totalMinionsKilled / m.gameDuration) * 60)),
      }]
    },
  },
  {
    name: "records-torneo",
    test: has("SELECT DISTINCT ON (mp.participant_id, r.record)"),
    run: (w, v) => {
      const best = new Map<string, Row>()
      for (const { m } of windowMatches(w, v[0], v[1])) {
        const values = { kills: m.kills, assists: m.assists, damage: m.totalDamageDealtToChampions, cs_per_min: (m.totalMinionsKilled / m.gameDuration) * 60, duration: m.gameDuration }
        for (const [record, value] of Object.entries(values)) {
          const key = `${m.participantId}|${record}`
          const prev = best.get(key)
          if (prev && (num(prev.value) > value || (prev.value === value && num(prev.game_start_timestamp) <= m.gameStartTimestamp))) continue
          best.set(key, { participant_id: m.participantId, record, value, champion_name: m.championName, game_start_timestamp: String(m.gameStartTimestamp) })
        }
      }
      return [...best.values()]
    },
  },
  {
    name: "campeones-totales",
    test: has("SELECT mp.participant_id, p.alias, p.game_name, p.tag_line, mp.champion_name", "GROUP BY mp.participant_id, p.alias"),
    run: (w, v) => {
      const groups = new Map<string, MockMatchRow[]>()
      const players = new Map<string, { alias: string; game_name: string; tag_line: string }>()
      for (const { m, p } of windowMatches(w, v[0], v[1])) {
        players.set(m.participantId, { alias: p.alias, game_name: p.gameName, tag_line: p.tagLine })
        const key = `${m.participantId}|${m.championName}`
        groups.set(key, [...(groups.get(key) ?? []), m])
      }
      return [...groups.values()].map((ms) => ({
        participant_id: ms[0].participantId, ...players.get(ms[0].participantId), champion_name: ms[0].championName, ...countWins(ms),
        kills: sum(ms.map((m) => m.kills)), deaths: sum(ms.map((m) => m.deaths)), assists: sum(ms.map((m) => m.assists)),
      }))
    },
  },
  {
    name: "campeones-promedios",
    test: has("AS avg_gold_per_min", "GROUP BY mp.champion_name"),
    run: (w, v) => {
      const groups = new Map<string, MockMatchRow[]>()
      for (const { m } of windowMatches(w, v[1], v[2])) {
        if (m.participantId === str(v[0])) groups.set(m.championName, [...(groups.get(m.championName) ?? []), m])
      }
      return [...groups].map(([champion_name, ms]) => ({
        champion_name, games: ms.length,
        avg_cs_per_min: avg(ms.map((m) => (m.totalMinionsKilled / m.gameDuration) * 60)),
        avg_gold_per_min: avg(ms.map((m) => (m.goldEarned / m.gameDuration) * 60)),
        penta_kills: sum(ms.map(mockPentaKills)), penta_games: ms.length,
      }))
    },
  },
  {
    name: "perfil-campeones",
    test: has("SELECT champion_name AS name, COUNT(*)::int AS games", "GROUP BY champion_name"),
    run: (w, v) => {
      const groups = new Map<string, { name: string; games: number; wins: number }>()
      for (const m of visibleMatches(w)) {
        if (m.participantId !== str(v[0]) || m.gameStartTimestamp < num(v[1]) || m.gameStartTimestamp >= num(v[2]) || m.gameDuration < 300) continue
        const g = groups.get(m.championName) ?? { name: m.championName, games: 0, wins: 0 }
        g.games++
        if (m.win) g.wins++
        groups.set(m.championName, g)
      }
      return [...groups.values()].sort((a, b) => b.games - a.games || b.wins - a.wins || a.name.localeCompare(b.name)).slice(0, num(v[3]))
    },
  },
  {
    name: "historial-partidas",
    // El ranking (suspensiones) no pide `end_context`; el histórico sí. La simulación no tiene ese dato (null).
    test: (q) => /SELECT match_id, game_start_timestamp, win, kills, deaths, assists, champion_name, game_duration(, team_position, team_id, end_context)? FROM match_participants WHERE participant_id = \?/.test(q),
    run: (w, v) =>
      visibleMatches(w)
        .filter((m) => m.participantId === str(v[0]) && m.gameStartTimestamp >= num(v[1]) && m.gameStartTimestamp < num(v[2]))
        .sort(asc((m) => m.gameStartTimestamp))
        .map((m) => ({
          match_id: m.matchId, game_start_timestamp: String(m.gameStartTimestamp), win: m.win, kills: m.kills,
          deaths: m.deaths, assists: m.assists, champion_name: m.championName, game_duration: m.gameDuration,
          team_position: m.teamPosition ?? null, team_id: m.teamId,
        })),
  },
  {
    name: "historial-sincronizacion",
    test: has("AS inserted_ms", "AS last_end_ms FROM match_participants"),
    run: (w) => {
      const ms = visibleMatches(w)
      if (ms.length === 0) return [{ inserted_ms: null, last_end_ms: null }]
      let inserted = 0
      let lastEnd = 0
      for (const m of ms) {
        inserted = Math.max(inserted, Date.parse(m.ingestedAt))
        lastEnd = Math.max(lastEnd, m.gameStartTimestamp + m.gameDuration * 1000)
      }
      return [{ inserted_ms: String(inserted), last_end_ms: String(lastEnd) }]
    },
  },
  {
    name: "partidas-recientes",
    test: has("mp.game_start_timestamp, mp.team_position FROM match_participants mp", "LIMIT 8"),
    run: (w, v) =>
      windowMatches(w, v[0], v[1])
        .sort(asc((x) => -x.m.gameStartTimestamp))
        .slice(0, 8)
        .map(({ m, p }) => ({
          match_id: m.matchId, alias: p.alias, game_name: p.gameName, tag_line: p.tagLine, champion_name: m.championName,
          win: m.win, kills: m.kills, deaths: m.deaths, assists: m.assists, game_duration: m.gameDuration,
          game_start_timestamp: String(m.gameStartTimestamp), team_position: m.teamPosition,
        })),
  },
  {
    name: "tops",
    test: has("GROUP BY p.id, p.alias, p.game_name, p.tag_line"),
    run: (w, v) => {
      const groups = new Map<string, { p: MockParticipant; ms: MockMatchRow[] }>()
      for (const { m, p } of windowMatches(w, v[0], v[1])) {
        const g = groups.get(p.id) ?? { p, ms: [] }
        g.ms.push(m)
        groups.set(p.id, g)
      }
      return [...groups.values()].map(({ p, ms }) => ({
        alias: p.alias, game_name: p.gameName, tag_line: p.tagLine, games: ms.length,
        total_kills: sum(ms.map((m) => m.kills)), total_deaths: sum(ms.map((m) => m.deaths)), total_assists: sum(ms.map((m) => m.assists)),
        avg_cs_per_min: avg(ms.filter((m) => m.gameDuration > 0).map((m) => (m.totalMinionsKilled / m.gameDuration) * 60)),
      }))
    },
  },
  {
    name: "prediccion-participantes",
    test: has("SELECT p.id, p.game_name, p.tag_line, p.alias, p.puuid, to_jsonb(p) ->> 'competition_status' AS competition_status"),
    run: (w) => activeParticipants(w).map((p) => ({
      id: p.id, game_name: p.gameName, tag_line: p.tagLine, alias: p.alias, puuid: p.puuid,
      competition_status: p.competitionStatus, prize_eligible: p.prizeEligible ? "true" : "false", twitch_username: p.twitchUsername,
    })),
  },
  {
    name: "prediccion-dias",
    test: has("MIN(game_start_timestamp) AS first_ts, MAX(game_start_timestamp) AS last_ts FROM match_participants"),
    run: (w, v) => {
      const groups = new Map<string, MockMatchRow[]>()
      for (const { m } of windowMatches(w, v[0], v[1]).sort(asc((x) => x.m.gameStartTimestamp))) {
        const key = `${m.participantId}|${toEventDateString(new Date(m.gameStartTimestamp))}`
        groups.set(key, [...(groups.get(key) ?? []), m])
      }
      return [...groups].map(([key, ms]) => ({
        participant_id: key.split("|")[0], ...countWins(ms),
        first_ts: String(ms[0].gameStartTimestamp), last_ts: String(ms[ms.length - 1].gameStartTimestamp),
      }))
    },
  },
  {
    name: "estadisticas-torneo",
    test: has(`COALESCE(s.rank_value, 0) AS "snapshotRankValue"`),
    run: (w, v) => {
      const snaps = snapshotRows(w, v[0], v[1])
      const ms = windowMatches(w, v[2], v[3])
      return activeParticipants(w).map((p) => {
        const last = snaps.filter((x) => x.p.id === p.id).sort(asc((x) => x.s.date)).pop()
        const { games, wins } = countWins(ms.filter((x) => x.p.id === p.id).map((x) => x.m))
        return {
          gameName: p.gameName, tagLine: p.tagLine, alias: p.alias, puuid: p.puuid, region: p.region,
          snapshotRankValue: last?.rankValue ?? 0, tournamentGames: games, tournamentWins: wins,
        }
      })
    },
  },
]

// "snapshots-alias" se resuelve aparte: dos rutas lo usan con distinto ORDER BY.
function snapshotsAlias(q: string, w: MockWorld, v: Values): Row[] {
  const rows = snapshotRows(w, v[0], v[1])
  rows.sort(
    q.includes("ORDER BY p.alias ASC, rs.snapshot_date ASC")
      ? (a, b) => a.p.alias.localeCompare(b.p.alias) || a.s.date.localeCompare(b.s.date)
      : (a, b) => a.s.date.localeCompare(b.s.date) || a.p.alias.localeCompare(b.p.alias),
  )
  return rows.map(({ s, p, rankValue }) => ({ alias: p.alias, snapshot_date: s.date, tier: s.tier, rank: s.rank, lp: s.lp, rank_value: rankValue }))
}

/** Resuelve una consulta. Exportada para pruebas. */
export function runMockQuery(strings: readonly string[], values: Values): Row[] {
  const q = normalizeSql(strings)
  const w = world()
  if (w.state.apiErrors) throw new MockSqlError("Error de base de datos simulado (escenario 'Errores de API').")
  const handler = HANDLERS.find((h) => h.test(q))
  if (!handler) throw new MockSqlError(`Consulta no simulada: ${q.slice(0, 120)}…`)
  if (handler.name === "snapshots-alias") return snapshotsAlias(q, w, values)
  const filter = REMAKE_FILTER.exec(q)
  remakeMinSeconds = filter ? Number(filter[3]) : null
  try {
    return handler.run(w, values)
  } finally {
    remakeMinSeconds = null
  }
}

export function mockHandlerNames(): string[] {
  return HANDLERS.map((h) => h.name)
}

/** Función compatible con la plantilla etiquetada de Neon: `sql\`...\``. */
export function createMockSql() {
  const fn = (strings: TemplateStringsArray, ...values: Values) => Promise.resolve().then(() => runMockQuery(strings, values))
  return Object.assign(fn, {
    query: () => Promise.reject(new MockSqlError("sql.query no está disponible en el modo simulación.")),
    transaction: () => Promise.reject(new MockSqlError("sql.transaction no está disponible en el modo simulación.")),
  })
}
