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

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 10, 28, 15, 0, 0)

type Seed = { alias: string; tier: string; rank: string; lp: number; wins: number; losses: number; role: string }

const SEEDS: Seed[] = [
  { alias: "MockAlfa", tier: "DIAMOND", rank: "II", lp: 54, wins: 61, losses: 48, role: "MID" },
  { alias: "MockBeta", tier: "EMERALD", rank: "I", lp: 87, wins: 72, losses: 66, role: "JUNGLE" },
  { alias: "MockGamma", tier: "EMERALD", rank: "III", lp: 12, wins: 40, losses: 43, role: "ADC" },
  { alias: "MockDelta", tier: "PLATINUM", rank: "I", lp: 99, wins: 30, losses: 25, role: "SUPPORT" },
  { alias: "MockEpsilon", tier: "GOLD", rank: "II", lp: 33, wins: 18, losses: 22, role: "TOP" },
]

export const MOCK_ALIASES = SEEDS.map((s) => s.alias)

export const leaderboard: ParticipantRow[] = SEEDS.map((s, i) => ({
  base: { alias: s.alias, gameName: s.alias, tagLine: "E2E", twitch: i === 0 ? "mock_streamer" : "" },
  data: {
    puuid: `mock-puuid-${i}`,
    riotId: `${s.alias}#E2E`,
    soloQ: { tier: s.tier, rank: s.rank, lp: s.lp, wins: s.wins, losses: s.losses },
  },
  online: i < 2,
  lpToday: [12, -8, 0, 21, null][i] ?? null,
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
  currentRankValue: 2800 - i * 300,
  winrate: Math.round((s.wins / (s.wins + s.losses)) * 100),
  avgDailyRankValue: 15 - i * 4,
  score: 90 - i * 12,
  pct: [38, 26, 17, 12, 7][i],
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

export const twitchLive = { streamers: [] as { username: string; alias: string; thumbnailUrl: string }[] }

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
}
