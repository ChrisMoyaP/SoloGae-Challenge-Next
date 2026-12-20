import { createHash } from "node:crypto"
import type { EventConfig } from "@/constants/events"
import { ENTRY_FEE_CLP } from "@/constants/edition"
import { PRIZE_CATEGORIES } from "@/constants/prizes"
import { drawEventKey, riotIdKey } from "@/lib/challenges"
import { computeChallengesResponse } from "@/lib/challengesServer"
import { isPrizeEligible, leaderboardAdminFlags } from "@/lib/eligibility"
import { buildLeaderboardRows } from "@/lib/leaderboardServer"
import { allocatePrizes, computeFinalAmounts, rankingEntries, type PrizeAllocation } from "@/lib/prizeAllocation"
import { countActiveParticipants, computePrizeDistribution } from "@/utils/prizePool"
import type { ClosurePool, SoloQSnapshot } from "@/types/Closure"
import type { FrozenResults } from "./repository"

/**
 * RF-C6-15 — Cálculo DEFINITIVO de ganadores en el servidor, con el rango capturado al cierre.
 * Usa exactamente las mismas funciones que la interfaz (asignación central y montos), así que el
 * resultado persistido coincide con lo que el sitio mostraba antes de aprobar.
 */
export interface ComputedResults {
  results: FrozenResults
  allocation: PrizeAllocation
}

/**
 * RF-C7-05: `poolInput` es el pozo congelado al inicio (basis "frozen"). Si no existe, quien llama
 * entrega los participantes confirmados al aprobar ("calculated"); si tampoco se pudieron contar
 * (null), se usa de forma conservadora a los participantes visibles no retirados del ranking.
 */
export async function computeFinalResults(
  cfg: EventConfig,
  frozen: ReadonlyMap<string, SoloQSnapshot | null>,
  computedAt: string,
  poolInput: ClosurePool | null = null,
): Promise<ComputedResults> {
  const [leaderboard, challenges] = await Promise.all([buildLeaderboardRows(cfg, { frozen }), computeChallengesResponse(cfg)])
  const pool: ClosurePool = poolInput ?? { participants: countActiveParticipants(leaderboard), basis: "calculated" }
  const distribution = computePrizeDistribution({ participants: pool.participants, entryFee: ENTRY_FEE_CLP })
  const ranking = rankingEntries(
    leaderboard,
    challenges.players,
    (r) => isPrizeEligible(leaderboardAdminFlags(r.base)),
    (r) => riotIdKey(r.base.gameName, r.base.tagLine),
  )
  const allocation = allocatePrizes({ ranking, challenges, cfg, nowMs: Date.parse(computedAt), closureApproved: true })
  const amounts = computeFinalAmounts(distribution, allocation)
  const categories = PRIZE_CATEGORIES.map((c) => {
    const a = amounts.categories[c.id]
    const winners = allocation.categories[c.id].winners
    return {
      id: c.id,
      outcome: allocation.categories[c.id].outcome,
      winners: a.shares.length ? a.shares : winners.map((w) => ({ key: w.key, alias: w.alias, amount: 0 })),
      base: a.base,
      final: a.final,
      status: a.status,
    }
  })
  return {
    allocation,
    results: {
      version: 1,
      eventKey: drawEventKey(cfg),
      computedAt,
      pool: { ...pool, total: distribution.total, entryFee: distribution.entryFee },
      leaderboard,
      challenges,
      categories,
      assigned: amounts.assigned,
      pending: amounts.pending,
    },
  }
}

/** Huella de los resultados (verificación de que no cambiaron después de aprobar). */
export function resultsHash(results: FrozenResults): string {
  return createHash("sha256").update(JSON.stringify(results), "utf8").digest("hex")
}
