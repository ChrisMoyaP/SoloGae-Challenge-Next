/**
 * Eje Y del gráfico de rango ajustado a los datos (valor = calcRankValue).
 * Cada división ocupa 100 puntos: Esmeralda IV 0 LP = 2100, Esmeralda I = 2400, Diamante IV = 2500.
 */
const TIER_SHORT = ["Hierro", "Bronce", "Plata", "Oro", "Plat", "Esm", "Dia"]
const DIVISIONS = ["IV", "III", "II", "I"]
export const APEX_VALUE = 2900

/** Etiqueta del inicio de una división (valor múltiplo de 100). */
export function divisionLabel(value: number): string {
  if (value >= APEX_VALUE) return "Master+"
  if (value < 100) return "Hierro IV"
  const steps = Math.floor((value - 100) / 100)
  const tier = TIER_SHORT[Math.floor(steps / 4)] ?? "Dia"
  return `${tier} ${DIVISIONS[steps % 4]}`
}

/** Dominio y marcas: de la división del mínimo a la siguiente del máximo; marca por división (o por liga si hay muchas). */
export function rankAxis(values: readonly number[]): { domain: [number, number]; ticks: number[] } {
  const finite = values.filter((v) => Number.isFinite(v))
  if (finite.length === 0) return { domain: [0, 3000], ticks: [0, 1000, 2000, 3000] }
  let lo = Math.floor(Math.min(...finite) / 100) * 100
  let hi = Math.ceil(Math.max(...finite) / 100) * 100
  if (hi === Math.max(...finite)) hi += 100
  if (hi - lo < 200) { lo -= 100; hi += 100 }
  lo = Math.max(0, lo)
  const step = hi - lo > 1600 ? 400 : 100
  const ticks: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v)
  return { domain: [lo, hi], ticks }
}
