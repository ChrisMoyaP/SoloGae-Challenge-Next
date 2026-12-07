import { PRIZE_CATEGORIES, type PrizeCategory, type PrizeCategoryId } from "@/constants/prizes"

/**
 * Distribución dinámica del pozo (RF-15).
 *
 * Reglas (confirmadas por la administración):
 * 1. Pozo = participantes considerados × valor de inscripción.
 * 2. Categorías `percent` (Campeón general: 50 %) → floor(pozo × % / 100).
 * 3. Categorías `entry_fee` (Perseverancia y El Constante) → una inscripción ($15.000) cada una.
 * 4. El saldo se reparte en partes iguales entre las categorías `remainder_share`
 *    (Mejor racha, Especialista, Mejor KDA).
 *
 * Redondeo (pesos enteros, determinista): cada parte del saldo es floor(saldo / n) y los
 * pesos sobrantes (saldo mod n, siempre < n) se asignan de a 1 en el orden de
 * PRIZE_CATEGORIES. Los pesos que se pierden al truncar un porcentaje pasan al saldo.
 * La suma de todos los premios es exactamente el pozo.
 *
 * Si el saldo resulta negativo (pozo insuficiente), no se devuelven montos: `valid = false`
 * con una advertencia, para no mostrar premios inválidos.
 */

export interface PrizeAmount {
  id: PrizeCategoryId
  category: PrizeCategory
  amount: number
  /** Porcentaje del pozo total (0–100, con decimales). */
  percent: number
}

export interface PrizeDistribution {
  participants: number
  entryFee: number
  total: number
  valid: boolean
  warning: string | null
  prizes: PrizeAmount[]
}

export interface PrizeDistributionInput {
  participants: number
  entryFee: number
  categories?: readonly PrizeCategory[]
}

export function computePrizeDistribution({
  participants,
  entryFee,
  categories = PRIZE_CATEGORIES,
}: PrizeDistributionInput): PrizeDistribution {
  const count = Number.isFinite(participants) ? Math.max(0, Math.floor(participants)) : 0
  const fee = Number.isFinite(entryFee) ? Math.max(0, Math.floor(entryFee)) : 0
  const total = count * fee
  const base: Omit<PrizeDistribution, "valid" | "warning" | "prizes"> = { participants: count, entryFee: fee, total }

  if (total === 0) {
    return { ...base, valid: false, warning: "Aún no hay participantes considerados para calcular el pozo.", prizes: [] }
  }

  const amounts = new Map<PrizeCategoryId, number>()
  let assigned = 0
  for (const c of categories) {
    if (c.allocation.kind === "percent") {
      const v = Math.floor((total * c.allocation.percent) / 100)
      amounts.set(c.id, v)
      assigned += v
    } else if (c.allocation.kind === "entry_fee") {
      amounts.set(c.id, fee)
      assigned += fee
    }
  }

  const sharers = categories.filter((c) => c.allocation.kind === "remainder_share")
  const remainder = total - assigned
  if (remainder < 0 || (sharers.length === 0 && remainder !== 0)) {
    return {
      ...base,
      valid: false,
      warning: `El pozo (${count} participantes) no alcanza para aplicar la distribución de premios.`,
      prizes: [],
    }
  }

  if (sharers.length > 0) {
    const each = Math.floor(remainder / sharers.length)
    let leftover = remainder - each * sharers.length
    for (const c of sharers) {
      const extra = leftover > 0 ? 1 : 0
      leftover -= extra
      amounts.set(c.id, each + extra)
    }
  }

  const prizes = categories.map((c) => {
    const amount = amounts.get(c.id) ?? 0
    return { id: c.id, category: c, amount, percent: (amount / total) * 100 }
  })

  const zeroShare = sharers.length > 0 && prizes.some((p) => p.category.allocation.kind === "remainder_share" && p.amount === 0)
  return {
    ...base,
    valid: true,
    warning: zeroShare ? "Con la cantidad actual de participantes algunas categorías no reciben monto." : null,
    prizes,
  }
}

export type PoolBasis = "confirmed" | "estimated"

/**
 * Participantes que se consideran para el pozo: pagos confirmados por la administración si
 * están configurados; si no, una estimación con los participantes activos.
 */
export function resolvePoolParticipants(
  confirmedPayments: number | null,
  activeParticipants: number,
): { participants: number; basis: PoolBasis } {
  if (confirmedPayments !== null) return { participants: confirmedPayments, basis: "confirmed" }
  return { participants: Math.max(0, activeParticipants), basis: "estimated" }
}
