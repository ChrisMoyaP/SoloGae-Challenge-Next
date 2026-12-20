import { PRIZE_CATEGORIES, type PrizeCategory, type PrizeCategoryId } from "@/constants/prizes"

/**
 * Distribución dinámica del pozo (RF-15, RF-C6-07, decisión D3 del ciclo 6).
 *
 * Reglas (confirmadas por la organización):
 * 1. Pozo = participantes confirmados × valor de inscripción (todos aportan; no hay invitados).
 * 2. Categorías `percent` (Campeón general: 50 %) → floor(pozo × % / 100). Siempre se respeta.
 * 3. El saldo cubre las categorías `fixed` EN ORDEN DE PRIORIDAD (orden de PRIZE_CATEGORIES:
 *    Top 2 hasta $30.000, luego El Constante hasta $15.000). Si el saldo no alcanza, la
 *    categoría recibe lo que queda (premio reducido) o $0.
 * 4. Lo que quede se reparte en partes iguales entre las categorías `remainder_share`
 *    (Mejor racha, Especialista, Mejor KDA); puede ser $0.
 *
 * Con la cuota de $15.000 y n ≥ 6 pagos, cada tercio es 2.500·n − 15.000 (siempre entero).
 * Con menos de 6 pagos se aplica la condición excepcional de pozo insuficiente (punto 3).
 *
 * Redondeo (pesos enteros, determinista): cada parte del saldo es floor(saldo / n) y los
 * pesos sobrantes (saldo mod n, siempre < n) se asignan de a 1 en el orden de
 * PRIZE_CATEGORIES. Los pesos que se pierden al truncar un porcentaje pasan al saldo.
 * Nunca hay montos negativos y la suma de todos los premios es exactamente el pozo.
 */

/** "full": monto completo · "reduced": premio fijo reducido por pozo insuficiente · "zero": $0. */
export type PrizeAmountStatus = "full" | "reduced" | "zero"

export interface PrizeAmount {
  id: PrizeCategoryId
  category: PrizeCategory
  amount: number
  /** Monto configurado de un premio fijo (null en categorías porcentuales o de saldo). */
  nominal: number | null
  status: PrizeAmountStatus
  /** Porcentaje del pozo total (0–100, con decimales). */
  percent: number
}

export interface PrizeDistribution {
  participants: number
  entryFee: number
  total: number
  valid: boolean
  /** Pozo insuficiente: alguna categoría recibe un premio reducido o $0 (D3). */
  insufficient: boolean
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
  const base: Omit<PrizeDistribution, "valid" | "insufficient" | "warning" | "prizes"> = { participants: count, entryFee: fee, total }

  if (total === 0) {
    return { ...base, valid: false, insufficient: false, warning: "Aún no hay participantes considerados para calcular el pozo.", prizes: [] }
  }

  const amounts = new Map<PrizeCategoryId, number>()
  let available = total
  for (const c of categories) {
    if (c.allocation.kind !== "percent") continue
    const v = Math.min(available, Math.floor((total * Math.max(0, c.allocation.percent)) / 100))
    amounts.set(c.id, v)
    available -= v
  }
  // Premios fijos en orden de prioridad: cada uno recibe lo que alcance, hasta su monto.
  for (const c of categories) {
    if (c.allocation.kind !== "fixed") continue
    const v = Math.min(available, Math.max(0, Math.floor(c.allocation.amount)))
    amounts.set(c.id, v)
    available -= v
  }

  const sharers = categories.filter((c) => c.allocation.kind === "remainder_share")
  if (sharers.length > 0) {
    const each = Math.floor(available / sharers.length)
    let leftover = available - each * sharers.length
    for (const c of sharers) {
      const extra = leftover > 0 ? 1 : 0
      leftover -= extra
      amounts.set(c.id, each + extra)
    }
    available = 0
  }
  // Sin categorías de saldo (configuración de prueba): el sobrante se suma a la primera categoría.
  if (available > 0 && categories.length > 0) amounts.set(categories[0].id, (amounts.get(categories[0].id) ?? 0) + available)

  const prizes: PrizeAmount[] = categories.map((c) => {
    const amount = amounts.get(c.id) ?? 0
    const nominal = c.allocation.kind === "fixed" ? Math.max(0, Math.floor(c.allocation.amount)) : null
    const status: PrizeAmountStatus = amount === 0 ? "zero" : nominal !== null && amount < nominal ? "reduced" : "full"
    return { id: c.id, category: c, amount, nominal, status, percent: (amount / total) * 100 }
  })

  const insufficient = prizes.some((p) => p.status !== "full")
  return {
    ...base,
    valid: true,
    insufficient,
    warning: insufficient
      ? `Pozo insuficiente (${count} ${count === 1 ? "inscripción" : "inscripciones"}): se aplica la distribución excepcional del reglamento y algunas categorías reciben un premio reducido o $0.`
      : null,
    prizes,
  }
}

/**
 * RF-C7-05 — Base del pozo: "frozen" (congelado al inicio por la organización) o "calculated"
 * (participantes confirmados actuales; aún sin congelar). Los resultados del ciclo 6 pudieron
 * guardar "confirmed"/"estimated": se normalizan con normalizePoolBasis.
 */
export type PoolBasis = "frozen" | "calculated"
export type LegacyPoolBasis = "confirmed" | "estimated"

export function normalizePoolBasis(basis: PoolBasis | LegacyPoolBasis): PoolBasis {
  return basis === "frozen" || basis === "confirmed" ? "frozen" : "calculated"
}

/** Participantes activos para la estimación del pozo (excluye el marcador administrativo RETIRADO). */
export function countActiveParticipants(rows: readonly { base: { twitch: string } }[]): number {
  return rows.filter((p) => p.base.twitch !== "RETIRADO").length
}
