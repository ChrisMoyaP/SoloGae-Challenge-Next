import type { ParticipantRow } from "@/types/ParticipantsRow"
import { PLATFORMS, parsePlatform, resolvePlatform, type PlatformId } from "@/constants/regions"

/** Clave estable de un participante (Riot ID). */
export function participantKey(base: { gameName: string; tagLine: string }): string {
  return `${base.gameName}#${base.tagLine}`
}

/**
 * Posición global de cada participante en el ranking unificado (RF-03).
 * `rows` llega ordenado por el criterio oficial (rango/división/LP, `compareByRank`) desde
 * /api/leaderboard, sin distinguir servidor. Filtros y búsquedas no alteran esta posición.
 */
export function computeGlobalPositions(rows: ParticipantRow[]): Map<string, number> {
  const positions = new Map<string, number>()
  rows.forEach((row, index) => positions.set(participantKey(row.base), index + 1))
  return positions
}

/** true si la fila pertenece al servidor filtrado ("ALL" o vacío = todos). */
export function matchesRegionFilter(row: ParticipantRow, filter: string): boolean {
  if (!filter || filter === "ALL") return true
  const wanted = parsePlatform(filter)
  if (!wanted) return true
  return resolvePlatform(row.base.region) === wanted
}

/** Servidores presentes entre los participantes, en el orden de PLATFORMS. */
export function availableRegions(rows: ParticipantRow[]): PlatformId[] {
  const present = new Set(rows.map((r) => resolvePlatform(r.base.region)))
  return (Object.keys(PLATFORMS) as PlatformId[]).filter((p) => present.has(p))
}
