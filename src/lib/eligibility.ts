import type { CompetitionStatus, PlayerChallengeStats } from "@/types/Challenges"

/**
 * RF-71 / RF-92 — Elegibilidad administrativa para premios. Módulo liviano (sin cálculos de
 * partidas) para que Inicio y el ranking lo usen sin cargar toda la lógica de desafíos.
 *
 * Elegible: no retirado (estado `withdrawn` o marcador histórico "RETIRADO"), no descalificado
 * y con derecho a premios. Una suspensión, por sí sola, no quita la elegibilidad: su efecto no
 * está definido por la administración.
 */
export type AdminFlags = Pick<PlayerChallengeStats, "competitionStatus" | "prizeEligible" | "retiredMarker">

const STATUSES: readonly CompetitionStatus[] = ["active", "withdrawn", "suspended", "disqualified"]

export function parseCompetitionStatus(v: unknown): CompetitionStatus {
  return typeof v === "string" && (STATUSES as readonly string[]).includes(v) ? (v as CompetitionStatus) : "active"
}

export function parseBool(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v
  if (v === "true") return true
  if (v === "false") return false
  return fallback
}

export function isPrizeEligible(p: AdminFlags): boolean {
  return p.prizeEligible && !p.retiredMarker && p.competitionStatus !== "withdrawn" && p.competitionStatus !== "disqualified"
}

/** Motivo por el que un participante no puede optar a premios (null si puede). */
export function prizeIneligibilityReason(p: AdminFlags): "Descalificado" | "Retirado" | "Sin derecho a premios" | null {
  if (p.competitionStatus === "disqualified") return "Descalificado"
  if (p.competitionStatus === "withdrawn" || p.retiredMarker) return "Retirado"
  if (!p.prizeEligible) return "Sin derecho a premios"
  return null
}

/** Estado administrativo de una fila del ranking general (/api/leaderboard). */
export function leaderboardAdminFlags(base: { competitionStatus?: string | null; prizeEligible?: boolean | string | null; twitch?: string | null }): AdminFlags {
  return {
    competitionStatus: parseCompetitionStatus(base.competitionStatus),
    prizeEligible: parseBool(base.prizeEligible, true),
    retiredMarker: base.twitch === "RETIRADO",
  }
}

/** Filas del ranking general que pueden optar a premios, en el mismo orden (Campeón general, destacados). */
export function prizeEligibleRows<T extends { base: Parameters<typeof leaderboardAdminFlags>[0] }>(rows: readonly T[]): T[] {
  return rows.filter((r) => isPrizeEligible(leaderboardAdminFlags(r.base)))
}
