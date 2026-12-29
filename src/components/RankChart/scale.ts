/**
 * Eje Y del gráfico de rango ajustado a los datos (valor = calcRankValue).
 * Cada división ocupa 100 puntos: Esmeralda IV 0 LP = 2100, Esmeralda I = 2400, Diamante IV = 2500.
 */
const TIER_SHORT = ["Hierro", "Bronce", "Plata", "Oro", "Plat", "Esm", "Dia"]
const DIVISIONS = ["IV", "III", "II", "I"]
export const APEX_VALUE = 2900

/** Etiqueta del inicio de una división (valor múltiplo de 100). */
export function divisionLabel(value: number): string {
  if (value >= APEX_VALUE) return "Maestro+"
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

/** Maestro, Gran Maestro y Challenger comparten escala de LP; se marcan en su mínimo (200 y 500 LP: el corte real varía cada día). */
const APEX_TICKS = [
  { value: APEX_VALUE, label: "Maestro" },
  { value: APEX_VALUE + 200, label: "Gran Maestro" },
  { value: APEX_VALUE + 500, label: "Challenger" },
]

/** Escala completa: una marca por división, de Hierro IV a Challenger; solo crece si alguien supera el tope. */
export function fullRankAxis(values: readonly number[]): { domain: [number, number]; ticks: number[] } {
  const top = values.reduce((max, v) => Math.max(max, Math.ceil(v / 100) * 100), APEX_VALUE + 600)
  const divisions = Array.from({ length: 28 }, (_, i) => (i + 1) * 100)
  return { domain: [100, top], ticks: [...divisions, ...APEX_TICKS.map((t) => t.value)] }
}

export function fullRankLabel(value: number): string {
  if (value < 100) return UNRANKED_LABEL
  return APEX_TICKS.find((t) => t.value === value)?.label ?? divisionLabel(value)
}

/**
 * Variación entre el primer y el último valor visible, en LP equivalentes (100 = una división).
 * Reemplaza el porcentaje sobre el puntaje, que no se interpreta (1 % ≈ 24 LP).
 */
export function formatRankDelta(values: readonly number[]): string {
  const finite = values.filter((v) => Number.isFinite(v))
  if (finite.length < 2) return "—"
  const diff = Math.round(finite[finite.length - 1] - finite[0])
  if (diff === 0) return "±0 LP"
  return diff > 0 ? `+${diff} LP` : `−${Math.abs(diff)} LP`
}

export const UNRANKED_LABEL = "Sin clasificar"

/**
 * Franja "Sin clasificar" bajo la escala: quien aún no tiene rango se ve al final sin asignarle LP.
 * `values` da una altura por jugador (separadas para que no se tapen); no son puntajes.
 */
export function unrankedBand(domain: readonly [number, number], count: number): { bottom: number; middle: number; values: number[] } {
  const [lo, hi] = domain
  const height = (hi - lo) * 0.06
  return {
    bottom: lo - height,
    middle: lo - height / 2,
    values: Array.from({ length: count }, (_, i) => lo - (height * (i + 1)) / (count + 1)),
  }
}
