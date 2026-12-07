"use client"

import { useMemo } from "react"
import { CONFIRMED_PAYMENTS, ENTRY_FEE_CLP } from "@/constants/edition"
import { computePrizeDistribution, resolvePoolParticipants, type PoolBasis, type PrizeDistribution } from "@/utils/prizePool"
import type { ParticipantRow } from "@/types/ParticipantsRow"
import { useConfirmedPayments } from "@/mock/client/runtime"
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
  // Pagos confirmados de la edición (en el modo simulación, los del panel de simulación).
  const confirmed = useConfirmedPayments(CONFIRMED_PAYMENTS)
  return useMemo(() => {
    const { participants, basis } = resolvePoolParticipants(confirmed, active)
    return {
      distribution: computePrizeDistribution({ participants, entryFee: ENTRY_FEE_CLP }),
      basis,
      loading: confirmed === null && leaderboard.isLoading,
    }
  }, [active, confirmed, leaderboard.isLoading])
}
