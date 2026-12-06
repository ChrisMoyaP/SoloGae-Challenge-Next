"use client"

import { useMemo } from "react"
import { CONFIRMED_PAYMENTS, ENTRY_FEE_CLP } from "@/constants/edition"
import { computePrizeDistribution, resolvePoolParticipants, type PoolBasis, type PrizeDistribution } from "@/utils/prizePool"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import { useLeaderboardQuery } from "./useSharedQueries"

/** Participantes activos para la estimación del pozo (excluye retirados). */
export function countActiveParticipants(rows: ParticipantRow[]): number {
  return rows.filter((p) => p.base.twitch !== "RETIRADO").length
}

export interface PrizeDistributionState {
  distribution: PrizeDistribution
  basis: PoolBasis
  loading: boolean
}

/**
 * Pozo y premios por categoría (RF-15). Única entrada de la UI al cálculo: inicio,
 * desafíos y perfil usan este hook para no duplicar fórmulas.
 */
export function usePrizeDistribution(): PrizeDistributionState {
  const leaderboard = useLeaderboardQuery()
  const active = countActiveParticipants(leaderboard.data ?? [])
  return useMemo(() => {
    const { participants, basis } = resolvePoolParticipants(CONFIRMED_PAYMENTS, active)
    return {
      distribution: computePrizeDistribution({ participants, entryFee: ENTRY_FEE_CLP }),
      basis,
      loading: CONFIRMED_PAYMENTS === null && leaderboard.isLoading,
    }
  }, [active, leaderboard.isLoading])
}
