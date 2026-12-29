/**
 * Datos ficticios para pruebas E2E. No corresponden a jugadores reales.
 * Tipados con src/types para detectar en compilación si cambia el contrato de la API.
 */
import type { ParticipantRow } from "@/types/ParticipantsRow"
import type { PredictionEntry } from "@/types/Prediction"
import type { PlayerSnapshots } from "@/types/Snapshot"
import type { LiveGamesResponse } from "@/types/LiveGame"
import type { TopsResponse, BestDaysResponse } from "@/types/Stats"
import type { CoincidenciasResponse } from "@/types/Coincidencias"
import type { ChallengesResponse } from "@/types/Challenges"
import type { PlayerHistoryResponse } from "@/types/PlayerHistory"
import type { PlayerProfileData } from "@/types/PlayerProfile"
import type { LiveStream, TwitchLiveResponse } from "@/types/TwitchLive"
import type { TournamentStats } from "@/hooks/useSharedQueries"
import { buildChallenges, type ChallengeMatchRow } from "@/lib/challenges"
import { manyGames, resetMatchSeq, TEST_EVENT, toChallengeRows } from "../../fixtures/scenario"

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 10, 28, 15, 0, 0)

type Seed = { alias: string; tier: string; rank: string; lp: number; wins: number; losses: number; role: string; region: string }

const SEEDS: Seed[] = [
  { alias: "MockAlfa", tier: "DIAMOND", rank: "II", lp: 54, wins: 61, losses: 48, role: "MID", region: "LA2" },
  { alias: "MockBeta", tier: "EMERALD", rank: "I", lp: 87, wins: 72, losses: 66, role: "JUNGLE", region: "EUW1" },
  { alias: "MockGamma", tier: "EMERALD", rank: "III", lp: 12, wins: 40, losses: 43, role: "ADC", region: "LA2" },
  { alias: "MockDelta", tier: "PLATINUM", rank: "I", lp: 99, wins: 30, losses: 25, role: "SUPPORT", region: "NA1" },
  { alias: "MockEpsilon", tier: "GOLD", rank: "II", lp: 33, wins: 18, losses: 22, role: "TOP", region: "KR" },
]

export const MOCK_ALIASES = SEEDS.map((s) => s.alias)

export const leaderboard: ParticipantRow[] = SEEDS.map((s, i) => ({
  base: { alias: s.alias, gameName: s.alias, tagLine: "E2E", twitch: i === 0 ? "mock_streamer" : "", region: s.region },
  data: {
    riotId: `${s.alias}#E2E`,
    soloQ: { tier: s.tier, rank: s.rank, lp: s.lp, wins: s.wins, losses: s.losses },
  },
  online: i < 2,
  lpToday: [12, -8, 0, 21, null][i] ?? null,
  lpTrendSince: i < 4 ? "2026-11-27T15:00:00.000Z" : null,
  role: s.role,
  streak: [true, false, true, true, false],
  lpUpDays: 4 - (i % 3),
  lpDownDays: 1 + (i % 2),
  inGame: i === 0,
  tournament: { games: 20 + i * 3, wins: 11 + i, losses: 9 + 2 * i },
}))

export const prediction: PredictionEntry[] = SEEDS.map((s, i) => ({
  alias: s.alias,
  gameName: s.alias,
  tagLine: "E2E",
  winrate: Math.round((s.wins / (s.wins + s.losses)) * 100),
  // El último no tiene datos suficientes (distinto de una opción baja).
  pct: [55, 30, 14.7, 0.3, null][i],
}))

export const snapshots: PlayerSnapshots[] = SEEDS.map((s, i) => ({
  alias: s.alias,
  snapshots: Array.from({ length: 5 }, (_, d) => ({
    date: new Date(NOW - (4 - d) * DAY).toISOString().slice(0, 10),
    tier: s.tier,
    rank: s.rank,
    lp: Math.max(0, s.lp - (4 - d) * 5),
    rankValue: 2800 - i * 300 - (4 - d) * 5,
  })),
}))

export const recentMatches = {
  matches: SEEDS.slice(0, 3).map((s, i) => ({
    matchId: `LA2_E2E_${i}`,
    alias: s.alias,
    gameName: s.alias,
    tagLine: "E2E",
    championName: ["Ahri", "LeeSin", "Jinx"][i],
    win: i !== 1,
    kills: 7 + i,
    deaths: 3 + i,
    assists: 9 - i,
    duration: 1800 + i * 120,
    gameStartTimestamp: NOW - (i + 1) * 60 * 60 * 1000,
  })),
}

const top = (value: (i: number) => number) =>
  SEEDS.slice(0, 3).map((s, i) => ({ alias: s.alias, gameName: s.alias, tagLine: "E2E", games: 20 + i, value: value(i) }))

export const tops: TopsResponse = {
  kills: top((i) => 9.4 - i),
  deaths: top((i) => 6.1 - i * 0.5),
  assists: top((i) => 11.2 - i),
  csPerMinute: top((i) => 8.3 - i * 0.4),
  kda: top((i) => 4.1 - i * 0.6),
}

export const bestDays: BestDaysResponse = {
  subidas: SEEDS.slice(0, 3).map((s, i) => ({ alias: s.alias, date: "2026-11-25", tier: s.tier, rank: s.rank, lp: s.lp, delta: 60 - i * 15 })),
  bajadas: SEEDS.slice(2, 5).map((s, i) => ({ alias: s.alias, date: "2026-11-26", tier: s.tier, rank: s.rank, lp: s.lp, delta: -(45 - i * 10) })),
}

export const coincidencias: CoincidenciasResponse = {
  totalCoincidencias: 3,
  totalDuelos: 2,
  leaderboard: [
    { alias: "MockAlfa", duelos: 2, wins: 2, winPct: 100 },
    { alias: "MockBeta", duelos: 2, wins: 0, winPct: 0 },
  ],
  duels: [{ aliasA: "MockAlfa", aliasB: "MockBeta", winsA: 2, winsB: 0, sameTeamCount: 1 }],
  recentMatches: [],
}

export const liveGames: LiveGamesResponse = { games: [] }

/** Partida en curso ficticia (RF-05): `tracked` = posición 0-9 → alias (0-4 azul, 5-9 rojo). */
export function liveGameMock(gameId: number, tracked: Record<number, string>, startedMsAgo: number, platform = "LA2"): LiveGamesResponse["games"][number] {
  const champs = ["Garen", "LeeSin", "Ahri", "Jinx", "Thresh", "Darius", "Vi", "Zed", "Caitlyn", "Lulu"]
  return {
    gameId, platform, queueId: 420, queueName: "Ranked Solo/Duo", gameLengthSeconds: 0, gameStartTime: Date.now() - startedMsAgo,
    trackedAliases: Object.values(tracked),
    players: champs.map((championName, i) => ({
      riotId: i === 3 ? "NombreDeInvocadorLargo#E2E" : `Rival ${i}#E2E`, championId: i + 1, championName, teamId: i < 5 ? 100 : 200,
      spell1Id: 4, spell2Id: 14, isTracked: i in tracked, trackedAlias: tracked[i] ?? null,
    })),
  }
}

// ── Desafíos (ciclo 2: seis categorías): calculados con la misma lógica que el servidor ──
// Escenario ficticio: MockAlfa/MockBeta/MockDelta superan 100 partidas; MockGamma (85) y
// MockEpsilon (20) no. MockAlfa y MockBeta empatan en El Constante (8 días).
const CHALLENGE_DEFS: { seed: number; n: number; champ: string; winEvery: number; k: number; d: number; a: number; fromDay?: number; perfectEvery?: number }[] = [
  { seed: 0, n: 110, champ: "Ahri", winEvery: 2, k: 8, d: 3, a: 9, perfectEvery: 7 },
  { seed: 1, n: 104, champ: "LeeSin", winEvery: 2, k: 6, d: 4, a: 7, perfectEvery: 15 },
  { seed: 2, n: 85, champ: "Jinx", winEvery: 3, k: 9, d: 4, a: 6, fromDay: 3 },
  { seed: 3, n: 101, champ: "Thresh", winEvery: 2, k: 1, d: 3, a: 14, fromDay: 1, perfectEvery: 20 },
  { seed: 4, n: 20, champ: "Garen", winEvery: 2, k: 5, d: 5, a: 3 },
]
resetMatchSeq()
const challengeRows: ChallengeMatchRow[] = CHALLENGE_DEFS.flatMap((def) => {
  const s = SEEDS[def.seed]
  const matches = manyGames(def.n, def).map((m, i) => ({
    ...m,
    matchId: `${s.region}_${def.seed}${String(i).padStart(4, "0")}`,
    // Algunas partidas con KDA perfecto (0 muertes), también derrotas.
    deaths: def.perfectEvery && i % def.perfectEvery === 0 ? 0 : m.deaths,
  }))
  return toChallengeRows({ alias: s.alias, gameName: s.alias, tagLine: "E2E", region: s.region }, matches)
})
export const challenges: ChallengesResponse = {
  generatedAt: "2026-12-01T15:00:00.000Z",
  ...buildChallenges(challengeRows, { cfg: TEST_EVENT, nowMs: Date.parse("2026-12-01T12:00:00-03:00") }),
  // RF-C6-14: el periodo de pruebas ya terminó; el cierre figura aprobado para ver resultados definitivos.
  closure: { status: "approved", approvedAt: "2026-12-01T15:00:00.000Z", pool: null },
}

// ── Historial de MockAlfa (RF-58): 5 días, día 3 sin partidas, sincronización tardía ──
const historyMatches = [
  ["2026-11-25T10:00:00-03:00", true], ["2026-11-25T22:30:00-03:00", false],
  ["2026-11-26T15:00:00-03:00", true], ["2026-11-26T23:45:00-03:00", true],
  ["2026-11-28T01:10:00-03:00", true], ["2026-11-28T19:00:00-03:00", false],
  ["2026-11-29T09:00:00-03:00", true], ["2026-11-29T11:00:00-03:00", true], ["2026-11-29T21:20:00-03:00", false],
] as const
export const playerHistory: PlayerHistoryResponse = {
  timeZone: "America/Santiago",
  event: { start: "2026-11-23T03:00:00.000Z", end: "2026-12-01T03:00:00.000Z" },
  lastSyncMs: Date.parse("2026-11-29T23:00:00-03:00"),
  matches: [...historyMatches].reverse().map(([iso, win], i) => ({
    matchId: `LA2_9${i}`, ts: Date.parse(iso), win, kills: 6 + (i % 3), deaths: 3, assists: 8, championName: i < 7 ? "Ahri" : "Zed", teamPosition: i < 7 ? "MIDDLE" : "TOP",
  })),
  // Solo el snapshot del primer día (escenario del problema reportado).
  snapshots: [{ date: "2026-11-25", tier: "DIAMOND", rank: "II", lp: 20, rankValue: 2520 }],
}

// ── RF-63: escenario obligatorio de 5 días (24→28-nov) con sincronización tardía el día 5,
// un remake (no cuenta) y partidas con KDA perfecto. Solo existe el snapshot del día 1.
const rf63Raw: [string, boolean, number, number, number, number][] = [
  // [inicio, victoria, kills, deaths, assists, duración s]
  ["2026-11-24T15:00:00-03:00", true, 6, 2, 8, 1800], ["2026-11-24T19:00:00-03:00", true, 9, 0, 7, 1700],
  ["2026-11-24T23:58:00-03:00", false, 2, 5, 3, 1900],
  ["2026-11-25T00:03:00-03:00", true, 9, 0, 7, 1600], ["2026-11-25T14:00:00-03:00", true, 4, 4, 4, 2000],
  ["2026-11-25T18:00:00-03:00", false, 0, 0, 0, 190], ["2026-11-25T21:00:00-03:00", true, 5, 1, 10, 1750],
  ["2026-11-27T20:00:00-03:00", false, 3, 6, 2, 2100],
  ["2026-11-28T10:00:00-03:00", true, 7, 2, 5, 1650], ["2026-11-28T11:00:00-03:00", true, 8, 1, 9, 1500],
  ["2026-11-28T12:10:00-03:00", true, 3, 0, 12, 1800],
]
export const rf63History: PlayerHistoryResponse = {
  timeZone: "America/Santiago",
  event: { start: "2026-11-23T03:00:00.000Z", end: "2026-12-01T03:00:00.000Z" },
  lastSyncMs: Date.parse("2026-11-28T13:00:00-03:00"),
  // Llegan desordenadas, como tras una recuperación retroactiva.
  matches: rf63Raw.map(([iso, win, kills, deaths, assists, duration], i) => ({
    matchId: `LA2_63${String(i).padStart(2, "0")}`, ts: Date.parse(iso), win, kills, deaths, assists, championName: i % 4 === 0 ? "Zed" : "Ahri", duration, teamId: i % 2 ? 200 : 100,
  })).reverse(),
  snapshots: [{ date: "2026-11-24", tier: "DIAMOND", rank: "II", lp: 20, rankValue: 2520 }],
}

export const playerProfile: PlayerProfileData = {
  gameName: "MockAlfa",
  tagLine: "E2E",
  region: "LA2",
  soloQ: { tier: "DIAMOND", rank: "II", leaguePoints: 54, wins: 61, losses: 48 },
  alias: "MockAlfa",
  twitchUsername: null,
  matches: [],
  topChamps: [{ name: "Ahri", games: 9, wins: 6 }],
}

export const tournamentStats: TournamentStats = {
  players: SEEDS.map((s, i) => ({
    gameName: s.alias, tagLine: "E2E", alias: s.alias, position: i + 1, rankValue: 2800 - i * 300,
    lp: s.lp, tier: s.tier, rank: s.rank, wins: 10 + i, losses: 8, wr: 55 - i,
  })),
  avgLp: 57, avgRankValue: 2200, minRankValue: 1600, maxRankValue: 2800, avgWr: 52,
}

// RF-73: por defecto nadie en directo (status "ok", lista vacía).
export const twitchLive: TwitchLiveResponse = { status: "ok", checkedAt: NOW, streamers: [] }

/** `n` transmisiones ficticias (canales inexistentes; el reproductor se sustituye en las pruebas). */
export function liveStreamsMock(n: number): TwitchLiveResponse {
  const streamers: LiveStream[] = Array.from({ length: n }, (_, i) => {
    const s = SEEDS[i % SEEDS.length]
    return {
      key: `twitch:mock_canal_${i + 1}`,
      platform: "twitch",
      channelUrl: `https://www.twitch.tv/mock_canal_${i + 1}`,
      videoId: null,
      username: `mock_canal_${i + 1}`,
      alias: i < SEEDS.length ? s.alias : `${s.alias} ${i + 1}`,
      gameName: s.alias,
      tagLine: "E2E",
      thumbnailUrl: "",
      title: `Partidas clasificatorias de prueba ${i + 1} · camino a Diamante`,
      viewers: 1250 - i * 180,
      startedAt: new Date(Date.parse("2026-11-29T20:00:00-03:00") - (i + 1) * 37 * 60_000).toISOString(),
      avatarUrl: null,
    }
  })
  return { status: "ok", checkedAt: NOW, streamers }
}

/**
 * Respuestas mock por ruta (pathname exacto, sin query string).
 * Para un requerimiento nuevo, agrega aquí la ruta o sobrescríbela en el test con `mockApi`.
 */
export const DEFAULT_API_MOCKS: Record<string, unknown> = {
  "/api/leaderboard": leaderboard,
  "/api/prediction": prediction,
  "/api/snapshots": snapshots,
  "/api/stats/recent-matches": recentMatches,
  "/api/stats/tops": tops,
  "/api/stats/best-days": bestDays,
  "/api/estadisticas/coincidencias": coincidencias,
  "/api/riot/live-games": liveGames,
  "/api/twitch/live": twitchLive,
  "/api/challenges": challenges,
  "/api/player/history": playerHistory,
  "/api/player": playerProfile,
  "/api/player/records": [
    { id: "kills", value: 19, championName: "Zed", ts: Date.parse("2026-11-26T15:00:00-03:00"), position: 1, players: 5 },
    { id: "assists", value: 25, championName: "Ahri", ts: Date.parse("2026-11-28T19:00:00-03:00"), position: 2, players: 5 },
    { id: "damage", value: 65351, championName: "Ahri", ts: Date.parse("2026-11-29T09:00:00-03:00"), position: 3, players: 5 },
    { id: "cs_per_min", value: 9.85, championName: "Ahri", ts: Date.parse("2026-11-25T10:00:00-03:00"), position: 1, players: 4 },
    { id: "duration", value: 3301, championName: "Zed", ts: Date.parse("2026-11-29T21:20:00-03:00"), position: 1, players: 5 },
  ],
  "/api/player/champions": [
    { championName: "Ahri", csPerMinute: 7.4, goldPerMinute: 412.6, pentaKills: 2, pentaKillsPartial: true, position: 2, players: 3, standings: [
      { position: 1, alias: "MockBeta", gameName: "MockBeta", tagLine: "E2E", games: 10, wins: 6, kda: 3.1 },
      { position: 2, alias: "MockAlfa", gameName: "MockAlfa", tagLine: "E2E", games: 7, wins: 4, kda: 4.2 },
      { position: 3, alias: "MockGamma", gameName: "MockGamma", tagLine: "E2E", games: 2, wins: 1, kda: 2 },
    ] },
    { championName: "Zed", csPerMinute: 6.8, goldPerMinute: null, pentaKills: null, pentaKillsPartial: true, position: 1, players: 1, standings: [{ position: 1, alias: "MockAlfa", gameName: "MockAlfa", tagLine: "E2E", games: 2, wins: 1, kda: 2 }] },
  ],
  "/api/participants/detail": {
    matches: [],
    stats: { games: 20, wins: 11, losses: 9, avgKills: 7, avgDeaths: 4, avgAssists: 8, avgKda: 3.75, avgKillParticipation: 0.55, avgDamagePerMinute: 640, avgCsPerMinute: 7.2 },
  },
  "/api/player/matches": { matches: [], total: 0, offset: 0, limit: 10, hasMore: false },
  "/api/tournament-stats": tournamentStats,
  // RF-104: por defecto el formulario de contacto está deshabilitado (sin configuración), como en producción.
  "/api/contact": { enabled: false },
}
