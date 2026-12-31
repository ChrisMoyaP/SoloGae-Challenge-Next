"use client"

import { useMemo } from "react"
import { ENTRY_FEE_CLP } from "@/constants/edition"
import { computePrizeDistribution, countActiveParticipants, normalizePoolBasis, type PoolBasis, type PrizeDistribution } from "@/utils/prizePool"
import { useChallengesQuery, useLeaderboardQuery } from "./useSharedQueries"

export { countActiveParticipants }

export interface PrizeDistributionState {
  distribution: PrizeDistribution
  basis: PoolBasis
  loading: boolean
}

/**
 * Pozo y premios por categoría (RF-15). Única entrada de la UI al cálculo: inicio,
 * desafíos y perfil usan este hook para no duplicar fórmulas.
 *
 * Fuente del pozo, en orden:
 *  1. Cierre aprobado (RF-C6-15): el pozo fijado en los resultados persistidos.
 *  2. RF-C7-05: el pozo del servidor (/api/challenges → pool): congelado al inicio o, mientras no
 *     se congele, los participantes confirmados (inscripciones no retiradas).
 *  3. Sin dato del servidor (cargando o respuesta antigua): estimación con el ranking.
 *  4. Antes del inicio (API cerradas): `preStart`, los confirmados contados al generar la página.
 */
export function usePrizeDistribution(preStart = 0): PrizeDistributionState {
  const leaderboard = useLeaderboardQuery()
  const challenges = useChallengesQuery()
  const active = leaderboard.data ? countActiveParticipants(leaderboard.data) : preStart
  const closurePool = challenges.data?.closure?.status === "approved" ? challenges.data.closure.pool : null
  const serverPool = challenges.data?.pool ?? null
  return useMemo(() => {
    const source = closurePool
      ? { participants: closurePool.participants, basis: normalizePoolBasis(closurePool.basis) }
      : serverPool
        ? { participants: serverPool.participants, basis: serverPool.status }
        : { participants: active, basis: "calculated" as const }
    return {
      distribution: computePrizeDistribution({ participants: source.participants, entryFee: ENTRY_FEE_CLP }),
      basis: source.basis,
      loading: !closurePool && !serverPool && leaderboard.isLoading,
    }
  }, [active, closurePool, serverPool, leaderboard.isLoading])
}
