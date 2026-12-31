"use client"

import { useMemo } from "react"
import { getEventConfig } from "@/constants/events"
import { riotIdKey } from "@/lib/challenges"
import { isPrizeEligible, leaderboardAdminFlags } from "@/lib/eligibility"
import { allocatePrizes, computeFinalAmounts, rankingEntries, type FinalAmounts, type PrizeAllocation } from "@/lib/prizeAllocation"
import { useChallengesQuery, useLeaderboardQuery } from "./useSharedQueries"
import { usePrizeDistribution, type PrizeDistributionState } from "./usePrizeDistribution"

export interface PrizeAllocationState extends PrizeDistributionState {
  /** null mientras cargan ranking y desafíos (o si alguno falló). */
  allocation: PrizeAllocation | null
  amounts: FinalAmounts | null
}

/**
 * RF-117/118/119 — Única entrada de la UI a la asignación de premios: combina el ranking general
 * (rango y LP de Riot) con las estadísticas competitivas de /api/challenges y aplica la
 * asignación central. Los componentes no deciden ganadores por su cuenta.
 */
export function usePrizeAllocation(preStart = 0): PrizeAllocationState {
  const leaderboard = useLeaderboardQuery()
  const challenges = useChallengesQuery()
  const pool = usePrizeDistribution(preStart)
  const rows = leaderboard.data
  const data = challenges.data
  const { distribution } = pool
  const allocation = useMemo(() => {
    if (!rows || !data) return null
    const ranking = rankingEntries(
      rows,
      data.players,
      (r) => isPrizeEligible(leaderboardAdminFlags(r.base)),
      (r) => riotIdKey(r.base.gameName, r.base.tagLine),
    )
    // RF-C6-14: tras el fin del torneo, resultados definitivos solo con el rango final capturado.
    const closureApproved = data.closure?.status === "captured" || data.closure?.status === "approved"
    return allocatePrizes({ ranking, challenges: data, cfg: getEventConfig(), nowMs: Date.now(), closureApproved })
  }, [rows, data])
  const amounts = useMemo(() => (allocation ? computeFinalAmounts(distribution, allocation) : null), [allocation, distribution])
  return { ...pool, allocation, amounts }
}
