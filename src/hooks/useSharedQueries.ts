"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ApiRequestError, fetchApi } from "@/lib/clientApi"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import type { PredictionEntry } from "@/types/Prediction"
import type { PlayerProfileData } from "@/types/PlayerProfile"
import type { IntradaySnapshotsResponse, PlayerSnapshots } from "@/types/Snapshot"
import type { LiveGamesResponse } from "@/types/LiveGame"
import { getEventConfig } from "@/constants/events"
import { hasQueryWindowOpened } from "@/constants/queryWindow"
import type { ChallengesResponse } from "@/types/Challenges"
import type { PlayerHistoryResponse } from "@/types/PlayerHistory"
import type { PlayerDetail, PlayerMatchesPage } from "@/types/MatchSummary"
import type { PlayerRecord } from "@/types/PlayerRecords"
import type { ChampionStats } from "@/types/ChampionStats"
import type { TwitchLiveResponse } from "@/types/TwitchLive"
import type { ContactAvailability } from "@/lib/contact/shared"

export interface TournamentPlayer {
  gameName: string; tagLine: string; alias: string; position: number; rankValue: number
  lp: number; tier: string | null; rank: string | null; wins: number; losses: number; wr: number
}

export interface TournamentStats {
  players: TournamentPlayer[]; avgLp: number; avgRankValue: number
  minRankValue: number; maxRankValue: number; avgWr: number
}

/**
 * Premios es pública antes del inicio: hasta que abra la ventana de consultas falla sin salir a la red.
 * No se usa `enabled`: cambiaría el primer render respecto del HTML del servidor.
 */
async function fetchTournamentData<T>(url: string, signal: AbortSignal): Promise<T> {
  if (!hasQueryWindowOpened(Date.now(), getEventConfig())) throw new ApiRequestError("Los datos estarán disponibles al comenzar el torneo.", 503)
  return fetchApi<T>(url, signal)
}

/** Identificador del periodo (nombre + inicio + fin): separa cachés de torneos distintos. */
function period(): string {
  return getEventConfig().periodKey
}

// Las claves de datos del torneo incluyen el periodo; live-games no depende de él.
export const queryKeys = {
  leaderboard: () => ["leaderboard", period()] as const,
  prediction: () => ["prediction", period()] as const,
  snapshots: () => ["snapshots", period()] as const,
  intradaySnapshots: (hours: number) => ["snapshots-intraday", period(), hours] as const,
  player: (gameName: string, tagLine: string) => ["player", period(), gameName, tagLine] as const,
  tournamentStats: () => ["tournament-stats", period()] as const,
  challenges: () => ["challenges", period()] as const,
  playerHistory: (gameName: string, tagLine: string) => ["player-history", period(), gameName.toLowerCase(), tagLine.toLowerCase()] as const,
  playerMatches: (gameName: string, tagLine: string) => ["player-matches", period(), gameName.toLowerCase(), tagLine.toLowerCase()] as const,
  liveGames: ["live-games"] as const,
  twitchLive: ["twitch-live"] as const,
  contactAvailability: ["contact-availability"] as const,
}

const SNAPSHOTS_STORAGE_PREFIX = "sologae:query:snapshots"

export function snapshotsStorageKey(): string {
  return `${SNAPSHOTS_STORAGE_PREFIX}:${period()}`
}

interface StoredSnapshots {
  data: PlayerSnapshots[]
  savedAt: number
}

function readStoredSnapshots(): StoredSnapshots | undefined {
  if (typeof window === "undefined") return undefined
  try {
    const parsed = JSON.parse(sessionStorage.getItem(snapshotsStorageKey()) ?? "null") as Partial<StoredSnapshots> | null
    if (!parsed || !Array.isArray(parsed.data) || typeof parsed.savedAt !== "number") return undefined
    return { data: parsed.data, savedAt: parsed.savedAt }
  } catch { return undefined }
}

/** Guarda los snapshots del periodo actual y elimina los de periodos anteriores (o del formato antiguo). */
export function storeSnapshots(data: PlayerSnapshots[], now = Date.now()) {
  try {
    const currentKey = snapshotsStorageKey()
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i)
      if (key && key.startsWith(SNAPSHOTS_STORAGE_PREFIX) && key !== currentKey) sessionStorage.removeItem(key)
    }
    sessionStorage.setItem(currentKey, JSON.stringify({ data, savedAt: now }))
  } catch {}
}

export function getStoredSnapshots(): PlayerSnapshots[] | undefined {
  return readStoredSnapshots()?.data
}

export function getStoredSnapshotsUpdatedAt(): number | undefined {
  return readStoredSnapshots()?.savedAt
}

export function useLeaderboardQuery() {
  return useQuery({ queryKey: queryKeys.leaderboard(), queryFn: ({ signal }) => fetchTournamentData<ParticipantRow[]>("/api/leaderboard", signal), staleTime: 60_000 })
}

export function usePredictionQuery() {
  return useQuery({ queryKey: queryKeys.prediction(), queryFn: ({ signal }) => fetchApi<PredictionEntry[]>("/api/prediction", signal), staleTime: 5 * 60_000 })
}

/**
 * Refresco del gráfico de rango: las capturas se guardan a los :00 y :30, así que basta con
 * revisar cada 5 min (solo con la pestaña visible) para mostrarlas a los pocos minutos.
 */
export const RANK_CHART_REFRESH_MS = 5 * 60_000

export function useSnapshotsQuery(options: { refetchIntervalMs?: number } = {}) {
  return useQuery({
    refetchInterval: options.refetchIntervalMs ?? false,
    refetchIntervalInBackground: false,
    queryKey: queryKeys.snapshots(),
    queryFn: async ({ signal }) => {
      const data = await fetchApi<PlayerSnapshots[]>("/api/snapshots", signal)
      storeSnapshots(data)
      return data
    },
    initialData: getStoredSnapshots,
    // Con la fecha real de guardado, React Query refetchea si el dato guardado ya está viejo.
    initialDataUpdatedAt: getStoredSnapshotsUpdatedAt,
    staleTime: 10 * 60_000,
  })
}

/** Evolución de rango cada 30 min (capturas ya guardadas por el snapshot programado). */
export function useIntradaySnapshotsQuery(hours: 24 | 48, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.intradaySnapshots(hours),
    queryFn: ({ signal }) => fetchApi<IntradaySnapshotsResponse>(`/api/snapshots/intraday?hours=${hours}`, signal),
    enabled,
    staleTime: 2 * 60_000,
    refetchInterval: RANK_CHART_REFRESH_MS,
    refetchIntervalInBackground: false,
    placeholderData: (prev) => prev,
  })
}

export function usePlayerQuery(gameName: string, tagLine: string) {
  return useQuery({
    queryKey: queryKeys.player(gameName, tagLine),
    queryFn: ({ signal }) => fetchApi<PlayerProfileData>(`/api/player?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`, signal),
    staleTime: 5 * 60_000,
  })
}

export function useTournamentStatsQuery() {
  return useQuery({ queryKey: queryKeys.tournamentStats(), queryFn: ({ signal }) => fetchApi<TournamentStats>("/api/tournament-stats", signal), staleTime: 5 * 60_000 })
}

export function useLiveGamesQuery(refetchIntervalMs = 30_000) {
  return useQuery({
    queryKey: queryKeys.liveGames,
    queryFn: ({ signal }) => fetchApi<LiveGamesResponse>("/api/riot/live-games", signal),
    staleTime: 25_000,
    refetchInterval: refetchIntervalMs,
    refetchIntervalInBackground: false,
  })
}

/** Clasificaciones de desafíos (Mejor racha, Mejor KDA) desde la base. RF-17/RF-19. */
export function useChallengesQuery() {
  return useQuery({ queryKey: queryKeys.challenges(), queryFn: ({ signal }) => fetchTournamentData<ChallengesResponse>("/api/challenges", signal), staleTime: 2 * 60_000 })
}

/** Partidas y snapshots almacenados de un participante para los gráficos históricos (RF-58/59). */
export function usePlayerHistoryQuery(gameName: string, tagLine: string) {
  return useQuery({
    queryKey: queryKeys.playerHistory(gameName, tagLine),
    queryFn: ({ signal }) => fetchApi<PlayerHistoryResponse>(`/api/player/history?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`, signal),
    staleTime: 2 * 60_000,
  })
}

/** CS, oro, pentakills y puesto por campeón (pestaña Campeones del perfil). */
export function useChampionStatsQuery(gameName: string, tagLine: string) {
  return useQuery({
    queryKey: ["player-champions", period(), gameName.toLowerCase(), tagLine.toLowerCase()],
    queryFn: ({ signal }) => fetchApi<ChampionStats[]>(`/api/player/champions?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`, signal),
    staleTime: 2 * 60_000,
  })
}

/** Récords personales del torneo (pestaña Logros del perfil). */
export function usePlayerRecordsQuery(gameName: string, tagLine: string) {
  return useQuery({
    queryKey: ["player-records", period(), gameName.toLowerCase(), tagLine.toLowerCase()],
    queryFn: ({ signal }) => fetchApi<PlayerRecord[]>(`/api/player/records?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`, signal),
    staleTime: 3 * 60_000,
  })
}

/** Promedios de un participante en todo el torneo. */
export function usePlayerDetailQuery(gameName: string, tagLine: string) {
  return useQuery({
    queryKey: ["player-detail", period(), gameName.toLowerCase(), tagLine.toLowerCase()],
    queryFn: ({ signal }) => fetchApi<PlayerDetail>(`/api/participants/detail?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`, signal),
    staleTime: 2 * 60_000,
  })
}

/** OBS-07: tamaño de página del historial completo. */
export const PLAYER_MATCHES_PAGE_SIZE = 10

/** OBS-07 — Una página (desde 1) del historial, leída de Neon (no consulta Riot). Al cambiar de página mantiene la anterior a la vista. */
export function usePlayerMatchesQuery(gameName: string, tagLine: string, page = 1) {
  const offset = (page - 1) * PLAYER_MATCHES_PAGE_SIZE
  return useQuery({
    queryKey: [...queryKeys.playerMatches(gameName, tagLine), offset],
    queryFn: ({ signal }) =>
      fetchApi<PlayerMatchesPage>(
        `/api/player/matches?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}&offset=${offset}&limit=${PLAYER_MATCHES_PAGE_SIZE}`,
        signal,
      ),
    placeholderData: keepPreviousData,
    staleTime: 2 * 60_000,
  })
}

/** Intervalo de consulta de transmisiones (RF-73: entre 60 y 120 s). */
export const TWITCH_LIVE_POLL_MS = 90_000

/**
 * Transmisiones en directo (RF-73). Una sola consulta compartida por Navbar, panel de streams
 * e Inicio; se pausa con la pestaña oculta y se refresca al volver.
 */
export function useTwitchLiveQuery() {
  return useQuery({
    queryKey: queryKeys.twitchLive,
    queryFn: ({ signal }) => fetchApi<TwitchLiveResponse>("/api/twitch/live", signal),
    staleTime: 60_000,
    refetchInterval: TWITCH_LIVE_POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: 1,
  })
}

/** RF-104 — Disponibilidad del formulario de contacto (solo un booleano; nunca la configuración). */
export function useContactAvailabilityQuery() {
  return useQuery({
    queryKey: queryKeys.contactAvailability,
    queryFn: ({ signal }) => fetchApi<ContactAvailability>("/api/contact", signal),
    staleTime: 5 * 60_000,
    retry: 1,
  })
}
