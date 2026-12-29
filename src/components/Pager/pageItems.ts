/**
 * Números visibles del paginador: primera, última y las vecinas de la actual. `null` marca un salto ("…").
 * Con más de 7 páginas siempre devuelve 7 elementos, para que el paginador no cambie de ancho.
 */
export function pageItems(current: number, totalPages: number): (number | null)[] {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
  if (totalPages <= 7) return range(1, totalPages)
  if (current <= 4) return [...range(1, 5), null, totalPages]
  if (current >= totalPages - 3) return [1, null, ...range(totalPages - 4, totalPages)]
  return [1, null, current - 1, current, current + 1, null, totalPages]
}
