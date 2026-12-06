/**
 * Categorías de premios de SoloGae 2 (RF-11, RF-12, RF-14, RF-16).
 *
 * Fuente única: cualquier componente que muestre premios debe leer de aquí y calcular
 * montos con `computePrizeDistribution` (src/utils/prizePool.ts). No duplicar fórmulas.
 *
 * Fuera de la distribución de SoloGae 2 (no agregar sin decisión de la administración):
 * - "Mayor Progresión" (RF-12): eliminada como premio. Las estadísticas de progreso del
 *   jugador (gráficos, mayores subidas/bajadas diarias) se conservan como información.
 * - Torneo 5v5 (RF-14): no participa del pozo. La sección Torneos sigue oculta
 *   (FEATURES.tournamentsPage = false) y no se reactiva aquí.
 */

export type PrizeCategoryId = "champion" | "streak" | "specialist" | "kda" | "perseverance" | "constant"

/**
 * - `active`: categoría y criterio confirmados; se muestra clasificación.
 * - `criteria_pending` / `to_announce`: estados históricos del ciclo 1 (ya no se usan en
 *   SoloGae 2; se conservan para ediciones futuras).
 */
export type PrizeCategoryStatus = "active" | "criteria_pending" | "to_announce"

/**
 * Regla de asignación del monto:
 * - `percent`: porcentaje del pozo total.
 * - `entry_fee`: monto fijo igual a una inscripción ($15.000 en SoloGae 2).
 * - `remainder_share`: parte igual del saldo restante entre todas las categorías de este tipo.
 */
export type PrizeAllocation =
  | { kind: "percent"; percent: number }
  | { kind: "entry_fee" }
  | { kind: "remainder_share" }

export interface PrizeCategory {
  id: PrizeCategoryId
  name: string
  description: string
  status: PrizeCategoryStatus
  allocation: PrizeAllocation
}

/**
 * Distribución oficial confirmada de SoloGae 2 (ciclo 2):
 * Campeón general 50 % · Perseverancia $15.000 · El Constante $15.000 · el restante, en
 * tercios, para Especialista, Mejor KDA y Mejor Racha.
 *
 * El orden del arreglo es el orden de presentación y también el orden determinista para
 * repartir los pesos sobrantes del redondeo entre las categorías `remainder_share`
 * (se mantiene el del ciclo 1: primero racha, luego especialista, luego KDA).
 */
export const PRIZE_CATEGORIES: readonly PrizeCategory[] = [
  {
    id: "champion",
    name: "Campeón general",
    description: "Primer lugar del ranking general al cierre del torneo.",
    status: "active",
    allocation: { kind: "percent", percent: 50 },
  },
  {
    id: "streak",
    name: "Mejor Racha",
    description:
      "Mayor cantidad de victorias consecutivas. Desempates: segunda mejor racha y luego KDA acumulado durante la mejor racha. Los remakes no suman ni cortan la racha.",
    status: "active",
    allocation: { kind: "remainder_share" },
  },
  {
    id: "specialist",
    name: "Especialista (OTP)",
    description:
      "Mayor cantidad de victorias con un mismo campeón. Desempates: win rate y luego KDA acumulado con ese campeón.",
    status: "active",
    allocation: { kind: "remainder_share" },
  },
  {
    id: "kda",
    name: "Mejor KDA",
    description:
      "Mayor KDA acumulado: (asesinatos + asistencias) / máx(1, muertes). Requiere más de 100 partidas válidas. Desempate: más partidas con KDA perfecto.",
    status: "active",
    allocation: { kind: "remainder_share" },
  },
  {
    id: "perseverance",
    name: "Perseverancia",
    description:
      "Penúltimo lugar del ranking final entre quienes cumplen: más de 100 partidas válidas, al menos 5 en los últimos 7 días del torneo y sin retiro, descalificación ni pérdida del derecho a premios.",
    status: "active",
    allocation: { kind: "entry_fee" },
  },
  {
    id: "constant",
    name: "El Constante",
    description:
      "Mayor cantidad de días distintos con al menos 3 partidas válidas (hora de Chile). Empate en el primer lugar: sorteo al cierre del torneo.",
    status: "active",
    allocation: { kind: "entry_fee" },
  },
]

export function getPrizeCategory(id: PrizeCategoryId): PrizeCategory {
  const found = PRIZE_CATEGORIES.find((c) => c.id === id)
  if (!found) throw new Error(`Categoría de premio desconocida: ${id}`)
  return found
}

export const PRIZE_STATUS_LABEL: Record<PrizeCategoryStatus, string> = {
  active: "Vigente",
  criteria_pending: "Criterio por confirmar",
  to_announce: "Por anunciar",
}
