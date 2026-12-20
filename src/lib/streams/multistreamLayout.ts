/**
 * Ciclo 8 (RF-MS-03…06) — Distribuciones de Multistream. Lógica pura: a partir del espacio disponible
 * (ancho del escenario y alto de la ventana bajo la barra superior) calcula el rectángulo de cada
 * reproductor, siempre en 16:9, con una separación uniforme y los grupos centrados.
 *
 * Los reproductores se posicionan en absoluto dentro de un mismo contenedor y su orden en el DOM no
 * cambia: al cambiar de modo o de principal no se vuelven a montar ni recargan (RF-MS-10).
 */

export type MultistreamLayout = "grid" | "side" | "bottom"

export const MULTISTREAM_LAYOUTS: readonly MultistreamLayout[] = ["grid", "side", "bottom"]

export const LAYOUT_LABEL: Record<MultistreamLayout, string> = {
  grid: "Cuadrícula",
  side: "Principal a la izquierda",
  bottom: "Principal arriba",
}

/** Separación uniforme entre reproductores (px). */
export const TILE_GAP = 10
/** Mínimos oficiales del reproductor de Twitch: 400 px de ancho Y 300 px de alto (YouTube: 200×200). */
export const TWITCH_MIN_WIDTH = 400
export const TWITCH_MIN_HEIGHT = 300
/**
 * Ancho mínimo de un reproductor en escritorio (px). Ciclo 9: los reproductores son 16:9 (sin deformar el
 * video), así que cumplir a la vez 400 px de ancho y 300 px de alto exige ⌈300 × 16/9⌉ = 534 px de ancho.
 * Si no caben, el escenario crece hacia abajo (desplazamiento vertical de la página), nunca hacia los lados.
 * En móvil (pantallas más angostas que 534 px) se usa una sola columna a todo el ancho: lo más cercano al
 * mínimo que permite la pantalla.
 */
export const MIN_TILE_WIDTH = Math.ceil(TWITCH_MIN_HEIGHT * (16 / 9))

const RATIO = 16 / 9

export interface TileRect {
  x: number
  y: number
  w: number
  h: number
}

export interface LayoutPlan {
  /** Modo efectivo (con una sola transmisión: "single"). */
  mode: MultistreamLayout | "single" | "empty"
  /** Alto total ocupado (el escenario toma este alto: sin espacios vacíos). */
  height: number
  tiles: Record<string, TileRect>
}

export interface LayoutBox {
  /** Ancho del escenario. */
  width: number
  /** Alto disponible en la ventana (bajo la barra superior). */
  height: number
}

export interface LayoutOptions {
  gap?: number
  /** Pantallas angostas (móvil): una columna a todo el ancho (lo más grande que permite la pantalla). */
  narrow?: boolean
  minWidth?: number
}

const hOf = (w: number) => w / RATIO

/** Coloca `keys` en filas de `cols` columnas, cada fila centrada en `width`, desde `top`. */
function placeRows(keys: string[], cols: number, w: number, width: number, top: number, gap: number, out: Record<string, TileRect>): number {
  const h = hOf(w)
  const rows = Math.ceil(keys.length / cols)
  for (let r = 0; r < rows; r++) {
    const row = keys.slice(r * cols, r * cols + cols)
    const rowWidth = row.length * w + (row.length - 1) * gap
    const x0 = (width - rowWidth) / 2
    row.forEach((k, i) => (out[k] = { x: x0 + i * (w + gap), y: top + r * (h + gap), w, h }))
  }
  return rows === 0 ? 0 : rows * h + (rows - 1) * gap
}

/** OBS-03: columnas preferidas de la cuadrícula: 2 → 2; 3–4 → 2 (2+1 centrado, 2×2); 5–9 → 3. */
export function preferredGridColumns(n: number): number {
  return n <= 2 ? Math.max(1, n) : Math.ceil(Math.sqrt(n))
}

/**
 * Columnas y ancho de la cuadrícula. OBS-03 (ciclo 9): prioriza el ANCHO disponible. Antes se elegía el
 * reproductor más grande que cupiera en el alto de la ventana, y con 2 transmisiones en un escenario de
 * ~1100 px una columna (limitada por el alto, ~613 px) "ganaba" a dos (~545 px): quedaban apiladas con los
 * costados vacíos. Ahora se usan las columnas preferidas y solo se reducen si el reproductor quedaría bajo
 * el mínimo oficial; el escenario crece hacia abajo (desplazamiento vertical), nunca hacia los lados.
 */
export function bestGrid(n: number, box: LayoutBox, gap: number, minWidth: number): { cols: number; w: number } {
  const widthFor = (c: number) => (box.width - (c - 1) * gap) / c
  let cols = Math.min(n, preferredGridColumns(n))
  while (cols > 1 && widthFor(cols) < minWidth) cols--
  return { cols, w: Math.max(0, widthFor(cols)) }
}

/**
 * @param keys      transmisiones seleccionadas, en su orden estable (orden de selección).
 * @param primary   clave del principal (si no está seleccionada, se usa la primera).
 */
export function planLayout(keys: string[], primary: string | null, layout: MultistreamLayout, box: LayoutBox, opts: LayoutOptions = {}): LayoutPlan {
  const gap = opts.gap ?? TILE_GAP
  const narrow = opts.narrow ?? false
  const minW = narrow ? 0 : Math.min(opts.minWidth ?? MIN_TILE_WIDTH, box.width)
  const W = Math.max(0, box.width)
  const H = Math.max(hOf(minW), box.height)
  const n = keys.length
  const tiles: Record<string, TileRect> = {}
  if (n === 0 || W === 0) return { mode: "empty", height: 0, tiles }

  if (n === 1) {
    const w = narrow ? W : Math.max(Math.min(W, H * RATIO), minW)
    tiles[keys[0]] = { x: (W - w) / 2, y: 0, w, h: hOf(w) }
    return { mode: "single", height: hOf(w), tiles }
  }

  const main = primary && keys.includes(primary) ? primary : keys[0]
  const others = keys.filter((k) => k !== main)
  const m = others.length

  if (narrow) {
    // Móvil (ciclo 9, mínimos de Twitch): una sola columna a todo el ancho, principal primero, en todos los modos.
    return { mode: layout, height: placeRows([main, ...others], 1, W, W, 0, gap, tiles), tiles }
  }

  if (layout === "grid") {
    const { cols, w } = bestGrid(n, { width: W, height: H }, gap, minW)
    return { mode: "grid", height: placeRows([main, ...others], cols, w, W, 0, gap, tiles), tiles }
  }

  if (layout === "side") {
    // Ancho de la columna con el que su alto total iguala al del principal, con tope y mínimo.
    const ideal = (W - gap - (m - 1) * gap * RATIO) / (m + 1)
    let S = Math.max(minW, Math.min(ideal, (W - gap) * 0.32))
    S = Math.min(S, (W - gap) / 2)
    let P = Math.min(W - gap - S, H * RATIO)
    // Si el principal quedó limitado por el alto, la columna se ajusta a ese alto (sin bajar del mínimo).
    const fit = ((hOf(P) - (m - 1) * gap) / m) * RATIO
    if (fit < S) {
      S = Math.max(minW, fit)
      P = Math.min(W - gap - S, H * RATIO)
    }
    const total = P + gap + S
    const x0 = (W - total) / 2
    tiles[main] = { x: x0, y: 0, w: P, h: hOf(P) }
    // Secundarios agrupados desde arriba, alineados con el borde superior del principal.
    others.forEach((k, i) => (tiles[k] = { x: x0 + P + gap, y: i * (hOf(S) + gap), w: S, h: hOf(S) }))
    const column = m * hOf(S) + (m - 1) * gap
    return { mode: "side", height: Math.max(hOf(P), column), tiles }
  }

  // "bottom": principal arriba y secundarios en una franja centrada debajo.
  let S = Math.max(minW, Math.min((W - (m - 1) * gap) / m, W * 0.3))
  S = Math.min(S, W)
  const cols = Math.max(1, Math.min(m, Math.floor((W + gap) / (S + gap))))
  const rows = Math.ceil(m / cols)
  const stripH = rows * hOf(S) + (rows - 1) * gap
  // El principal conserva protagonismo (al menos 1,6 veces un secundario) aunque la franja crezca.
  const P = Math.min(W, Math.max(S * 1.6, (H - gap - stripH) * RATIO))
  tiles[main] = { x: (W - P) / 2, y: 0, w: P, h: hOf(P) }
  placeRows(others, cols, S, W, hOf(P) + gap, gap, tiles)
  return { mode: "bottom", height: hOf(P) + gap + stripH, tiles }
}

/**
 * Sincroniza la selección con las transmisiones en directo (RF-MS-12): quita las que terminaron,
 * conserva el orden y no agrega las nuevas. Si el principal terminó, pasa a la primera restante.
 */
export function reconcileSelection(selected: string[], primary: string | null, liveKeys: string[]): { selected: string[]; primary: string | null } {
  const live = new Set(liveKeys)
  const next = selected.filter((k) => live.has(k))
  const nextPrimary = primary && next.includes(primary) ? primary : next[0] ?? null
  return { selected: next, primary: nextPrimary }
}

/** Selección inicial: el principal (si sigue en directo) y, a continuación, hasta completar `max`. */
export function initialSelection(liveKeys: string[], requestedPrimary: string | null, max: number): { selected: string[]; primary: string | null } {
  if (liveKeys.length === 0) return { selected: [], primary: null }
  const primary = requestedPrimary && liveKeys.includes(requestedPrimary) ? requestedPrimary : liveKeys[0]
  const selected = [primary, ...liveKeys.filter((k) => k !== primary)].slice(0, Math.max(1, max))
  return { selected, primary }
}
