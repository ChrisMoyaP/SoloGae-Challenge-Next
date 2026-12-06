/**
 * Definiciones únicas de KDA (RF-13, RF-61, RF-68). Ningún otro archivo debe reimplementarlas.
 *
 * 1. **KDA acumulado** (métrica oficial de premios, ranking, perfil, estadísticas):
 *      KDA = (asesinatos totales + asistencias totales) / máx(1, muertes totales)
 *    Se calcula sobre TOTALES. Con 0 muertes el divisor es 1.
 * 2. **KDA de una partida**: la misma fórmula aplicada a una sola partida.
 * 3. **Promedio de KDA por partida**: media de (2). NO es la métrica oficial (sobrepondera
 *    partidas con 0–1 muertes). Solo existe para mostrar la diferencia; si alguna pantalla
 *    la usa debe rotularla como "Promedio de KDA por partida".
 *
 * Clasificaciones y desempates: usar `compareKdaTotals` (comparación EXACTA con enteros,
 * sin redondeo ni error de coma flotante), nunca el valor formateado.
 */
export interface KdaTotals {
  kills: number
  deaths: number
  assists: number
}

/** Valor ≥ 0; null, NaN, negativos o infinitos cuentan como 0. */
function count(v: number | null | undefined): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0
}

/** KDA acumulado (o de una partida, si se pasan sus valores). */
export function calcKda({ kills, deaths, assists }: KdaTotals): number {
  return (count(kills) + count(assists)) / Math.max(1, count(deaths))
}

/** Suma de totales, tolerante a valores nulos o inválidos. */
export function sumKdaTotals(rows: readonly Partial<KdaTotals>[]): KdaTotals {
  let kills = 0
  let deaths = 0
  let assists = 0
  for (const r of rows) {
    kills += count(r.kills)
    deaths += count(r.deaths)
    assists += count(r.assists)
  }
  return { kills, deaths, assists }
}

/**
 * Compara dos KDA acumulados con precisión completa: (K1+A1)·máx(1,D2) vs (K2+A2)·máx(1,D1).
 * Devuelve < 0 si `a` es MAYOR (orden descendente), > 0 si es menor y 0 si son idénticos.
 */
export function compareKdaTotals(a: KdaTotals, b: KdaTotals): number {
  const left = (count(a.kills) + count(a.assists)) * Math.max(1, count(b.deaths))
  const right = (count(b.kills) + count(b.assists)) * Math.max(1, count(a.deaths))
  return right - left
}

/**
 * RF-68 — Partida con KDA perfecto: 0 muertes y al menos un asesinato o asistencia.
 * El resultado (victoria/derrota) no influye. 0/0/0 no es perfecta.
 */
export function isPerfectKdaMatch(m: Partial<KdaTotals>): boolean {
  const deaths = m.deaths
  if (typeof deaths !== "number" || !Number.isFinite(deaths) || deaths !== 0) return false
  return count(m.kills) + count(m.assists) >= 1
}

export function countPerfectKdaMatches(rows: readonly Partial<KdaTotals>[]): number {
  return rows.reduce((n, r) => n + (isPerfectKdaMatch(r) ? 1 : 0), 0)
}

/** Porcentaje (0–100) de partidas perfectas; null sin partidas. */
export function perfectKdaRate(perfect: number, games: number): number | null {
  return games > 0 ? (perfect / games) * 100 : null
}

/** Métrica DISTINTA (no oficial): promedio del KDA de cada partida. Ver encabezado. */
export function averageMatchKda(rows: readonly KdaTotals[]): number | null {
  if (rows.length === 0) return null
  return rows.reduce((s, r) => s + calcKda(r), 0) / rows.length
}

/** "3.45" — dos decimales (solo visualización; no usar para ordenar). */
export function formatKda(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : "—"
}
