/**
 * Categorías de premios de SoloGae 2 (RF-11, RF-12, RF-14, RF-16; ciclo 6: RF-C6-01…07).
 *
 * Fuente única: cualquier componente que muestre premios debe leer de aquí y calcular
 * montos con `computePrizeDistribution` (src/utils/prizePool.ts). No duplicar fórmulas.
 *
 * Fuera de la distribución de SoloGae 2 (no agregar sin decisión de la administración):
 * - "Mayor Progresión" (RF-12): eliminada como premio. Las estadísticas de progreso del
 *   jugador (gráficos, mayores subidas/bajadas diarias) se conservan como información.
 * - "Perseverancia" (RF-70): eliminada en el ciclo 6 (RF-C6-01). Las estadísticas de
 *   actividad (partidas por día y por semana) se conservan en src/lib/activity.ts.
 * - Torneo 5v5 (RF-14): no participa del pozo. La sección Torneos sigue oculta
 *   (FEATURES.tournamentsPage = false) y no se reactiva aquí.
 */

export type PrizeCategoryId = "champion" | "runner_up" | "constant" | "streak" | "specialist" | "kda"

/**
 * - `active`: categoría y criterio confirmados; se muestra clasificación.
 * - `criteria_pending` / `to_announce`: estados históricos del ciclo 1 (ya no se usan en
 *   SoloGae 2; se conservan para ediciones futuras).
 */
export type PrizeCategoryStatus = "active" | "criteria_pending" | "to_announce"

/**
 * Regla de asignación del monto:
 * - `percent`: porcentaje del pozo total.
 * - `fixed`: monto fijo en pesos chilenos enteros (Top 2 y El Constante).
 * - `remainder_share`: parte igual del saldo restante entre todas las categorías de este tipo.
 */
export type PrizeAllocation =
  | { kind: "percent"; percent: number }
  | { kind: "fixed"; amount: number }
  | { kind: "remainder_share" }

/**
 * Reglas de una categoría (RF-91). Fuente única: la tarjeta muestra solo `summary`; el icono de
 * información muestra `description` y estas reglas. Son el mismo reglamento, sin cambios.
 */
export interface PrizeRules {
  /** Cómo se ordena la clasificación. */
  ranking: string
  /** Criterios de desempate oficiales, en orden. */
  tiebreak: string
  /** Quién puede optar al premio. */
  eligibility: string
  /** Condiciones especiales (remakes, zona horaria, sorteos…). */
  special?: string
}

export interface PrizeCategory {
  id: PrizeCategoryId
  name: string
  /** Descripción breve (una línea) que se muestra en la tarjeta. */
  summary: string
  /** Descripción completa (tooltip de reglas). */
  description: string
  rules: PrizeRules
  status: PrizeCategoryStatus
  allocation: PrizeAllocation
}

/** Requisito administrativo común a todas las categorías (RF-71). */
export const ADMIN_ELIGIBILITY =
  "No estar retirado ni descalificado y conservar el derecho a premios. Una suspensión, por sí sola, no quita la elegibilidad, pero las partidas iniciadas durante ella no cuentan."

/** Mínimo de partidas válidas para Mejor KDA (RF-C6-04: "al menos 100"). */
export const KDA_MIN_GAMES_LABEL = 100

/** RF-118 / RF-C6-06 — Acumulación de premios (texto común). */
export const PRIZE_ACCUMULATION_RULES = [
  "1) Campeón general (Top 1): quien lo gana no opta a ninguna otra categoría.",
  "2) Top 2: puede ganar además Mejor Racha, Especialista (OTP) y Mejor KDA, pero no El Constante.",
  "3) Mejor Racha, Especialista (OTP) y Mejor KDA: se pueden ganar varias a la vez (incluso las tres) y también junto con El Constante.",
  "4) El Constante: un único ganador; excluye al Top 1 y al Top 2. Quien gana Racha, Especialista o KDA también puede ganarlo.",
  "Quien queda excluido conserva sus estadísticas en las clasificaciones; el premio pasa al siguiente elegible. Un ganador de un premio compartido también cuenta como ganador.",
] as const

/**
 * Distribución oficial de SoloGae 2 (ciclo 6, RF-C6-07):
 * Campeón general 50 % · Top 2 $30.000 · El Constante $15.000 · el saldo restante, en
 * tercios, para Mejor Racha, Especialista y Mejor KDA.
 *
 * El orden del arreglo es el orden de presentación y también el orden determinista para
 * repartir los pesos sobrantes del redondeo entre las categorías `remainder_share`
 * (primero racha, luego especialista, luego KDA).
 */
export const PRIZE_CATEGORIES: readonly PrizeCategory[] = [
  {
    id: "champion",
    name: "Campeón general",
    summary: "Primer lugar del ranking al cierre del torneo.",
    description: "Primer lugar del ranking general al cierre del torneo. Quien lo gana no opta a ninguna otra categoría.",
    rules: {
      ranking: "Rango y LP de SoloQ (Ranked Solo/Duo) al cierre del torneo, entre los participantes habilitados.",
      tiebreak:
        "1) Rango. 2) División. 3) LP. 4) Win rate exacto del torneo. 5) Más victorias válidas. Si persiste, resolución administrativa explícita y verificable (nunca por orden alfabético ni de inscripción).",
      eligibility: ADMIN_ELIGIBILITY,
    },
    status: "active",
    allocation: { kind: "percent", percent: 50 },
  },
  {
    id: "runner_up",
    name: "Top 2",
    summary: "Segundo lugar del ranking al cierre del torneo.",
    description:
      "Segundo lugar del ranking general al cierre del torneo. Puede ganar además Mejor Racha, Especialista y Mejor KDA, pero no El Constante.",
    rules: {
      ranking: "Rango y LP de SoloQ (Ranked Solo/Duo) al cierre del torneo, entre los participantes habilitados, después del campeón general.",
      tiebreak:
        "Los mismos del campeón general: 1) Rango. 2) División. 3) LP. 4) Win rate exacto del torneo. 5) Más victorias válidas. Si persiste, resolución administrativa explícita y verificable.",
      eligibility: ADMIN_ELIGIBILITY,
    },
    status: "active",
    allocation: { kind: "fixed", amount: 30_000 },
  },
  {
    id: "constant",
    name: "El Constante",
    summary: "Más días jugando al menos 3 partidas.",
    description:
      "Mayor cantidad de días distintos con al menos 3 partidas válidas (hora de Chile). Un único ganador. Excluye al Top 1 y al Top 2; los ganadores de Racha, Especialista y KDA pueden ganarlo. Empate en el primer lugar: sorteo al cierre del torneo.",
    rules: {
      ranking: "Mayor cantidad de días distintos con al menos 3 partidas válidas, entre quienes no ganaron Campeón general ni Top 2.",
      tiebreak: "Empate en el primer lugar: sorteo verificable al cierre del torneo, con igual probabilidad, sobre los candidatos definitivos (después de las exclusiones), registrado por la administración.",
      eligibility: ADMIN_ELIGIBILITY,
      special: "Los días se cuentan en hora de Chile (America/Santiago), según la hora de inicio de cada partida.",
    },
    status: "active",
    allocation: { kind: "fixed", amount: 15_000 },
  },
  {
    id: "streak",
    name: "Mejor Racha",
    summary: "Mayor cantidad de victorias consecutivas.",
    description:
      "Mayor cantidad de victorias consecutivas. Desempates: segunda mejor racha y luego KDA acumulado durante la mejor racha. Los remakes no suman ni cortan la racha, salvo los que provoque el propio participante por AFK, que la cortan. Una derrota por rendición con un compañero AFK tampoco la corta; si el AFK fue el participante, sí.",
    rules: {
      ranking: "Mayor cantidad de victorias consecutivas en partidas válidas del torneo.",
      tiebreak: "1) Segunda mejor racha (en un bloque distinto). 2) KDA acumulado durante la mejor racha. Si persiste, premio compartido en partes iguales.",
      eligibility: ADMIN_ELIGIBILITY,
      special: "Los remakes no suman ni cortan la racha, salvo los que provoque el propio participante por AFK, que la cortan. Una derrota por rendición con un compañero AFK tampoco la corta; si el AFK fue el participante, sí. Solo cuentan partidas Ranked Solo/Duo dentro del periodo del torneo.",
    },
    status: "active",
    allocation: { kind: "remainder_share" },
  },
  {
    id: "specialist",
    name: "Especialista (OTP)",
    summary: "Más victorias con un mismo campeón.",
    description:
      "Mayor cantidad de victorias con un mismo campeón, sin mínimo de partidas ni campeón declarado. Desempates: win rate y luego KDA acumulado con ese campeón.",
    rules: {
      ranking: "Mayor cantidad de victorias con un mismo campeón en partidas válidas del torneo. Se evalúan todos los campeones de cada participante.",
      tiebreak: "1) Win rate con ese campeón. 2) KDA acumulado con ese campeón. Si persiste, premio compartido en partes iguales.",
      eligibility: `Sin mínimo de partidas ni campeón declarado; requiere al menos una victoria válida. ${ADMIN_ELIGIBILITY}`,
    },
    status: "active",
    allocation: { kind: "remainder_share" },
  },
  {
    id: "kda",
    name: "Mejor KDA",
    summary: `Mayor KDA acumulado con al menos ${KDA_MIN_GAMES_LABEL} partidas.`,
    description:
      `Mayor KDA acumulado: (asesinatos + asistencias) / máx(1, muertes). Requiere al menos ${KDA_MIN_GAMES_LABEL} partidas válidas. Desempate: más partidas con KDA perfecto.`,
    rules: {
      ranking: "KDA acumulado del torneo: (asesinatos + asistencias) / máx(1, muertes).",
      tiebreak: "Más partidas con KDA perfecto (0 muertes y al menos un asesinato o asistencia). Si persiste, premio compartido en partes iguales.",
      eligibility: `Al menos ${KDA_MIN_GAMES_LABEL} partidas válidas. ${ADMIN_ELIGIBILITY}`,
    },
    status: "active",
    allocation: { kind: "remainder_share" },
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
