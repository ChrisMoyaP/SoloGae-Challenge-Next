import { describe, expect, it } from "vitest"
import { MIN_TILE_WIDTH, MULTISTREAM_LAYOUTS, initialSelection, planLayout, reconcileSelection, type LayoutPlan, type TileRect } from "./multistreamLayout"

const keys = (n: number) => ["twitch:a", "kick:b", "youtube:@c", "twitch:d", "kick:e", "youtube:@f"].slice(0, n)

// Ventana de escritorio típica (1440×900 bajo la barra superior) y móvil.
const DESK = { width: 1400, height: 760 }
const PHONE = { width: 380, height: 700 }
const GAP = 10
const ratio = (t: TileRect) => t.w / t.h
const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol
const cx = (t: TileRect) => t.x + t.w / 2

function sane(plan: LayoutPlan, box: { width: number }) {
  for (const t of Object.values(plan.tiles)) {
    expect(near(ratio(t), 16 / 9, 0.01)).toBe(true) // 16:9 sin deformar
    expect(t.x).toBeGreaterThanOrEqual(-0.5) // sin desbordes horizontales
    expect(t.x + t.w).toBeLessThanOrEqual(box.width + 0.5)
    expect(t.y + t.h).toBeLessThanOrEqual(plan.height + 0.5)
  }
  const ts = Object.values(plan.tiles)
  for (let i = 0; i < ts.length; i++)
    for (let j = i + 1; j < ts.length; j++) {
      const [a, b] = [ts[i], ts[j]]
      const overlap = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5
      expect(overlap).toBe(false)
    }
}

describe("REQ-RF-MS-03..06 distribuciones de Multistream", () => {
  it("cero y una transmisión: una sola ocupa todo el espacio (ancho o alto) en cualquier modo", () => {
    expect(planLayout([], null, "grid", DESK)).toMatchObject({ mode: "empty", tiles: {}, height: 0 })
    for (const l of MULTISTREAM_LAYOUTS) {
      const p = planLayout(keys(1), "twitch:a", l, DESK)
      expect(p.mode).toBe("single")
      const t = p.tiles["twitch:a"]
      expect(near(t.h, DESK.height) || near(t.w, DESK.width)).toBe(true)
      expect(near(cx(t), DESK.width / 2)).toBe(true)
      sane(p, DESK)
    }
  })

  it("cuadrícula con 3: dos arriba y uno centrado abajo, todos iguales y con separación uniforme", () => {
    const p = planLayout(keys(3), "youtube:@c", "grid", DESK)
    sane(p, DESK)
    const [a, b, c] = ["youtube:@c", "twitch:a", "kick:b"].map((k) => p.tiles[k])
    expect(near(a.y, b.y) && near(a.w, b.w) && near(a.w, c.w)).toBe(true)
    expect(near(b.x - (a.x + a.w), GAP)).toBe(true) // separación horizontal
    expect(near(c.y - (a.y + a.h), GAP)).toBe(true) // separación vertical (sin huecos)
    expect(near(cx(c), DESK.width / 2)).toBe(true) // fila incompleta centrada
    expect(near((a.x + b.x + b.w) / 2, DESK.width / 2)).toBe(true)
  })

  it("cuadrícula con 5 (3 columnas): la fila inferior de dos queda centrada", () => {
    // Ciclo 9: con el mínimo de 534 px, 3 columnas solo caben en pantallas anchas (1920 px).
    const WIDE = { width: 1920, height: 700 }
    const p = planLayout(keys(5), null, "grid", WIDE)
    sane(p, WIDE)
    const rows = new Map<number, TileRect[]>()
    for (const t of Object.values(p.tiles)) rows.set(Math.round(t.y), [...(rows.get(Math.round(t.y)) ?? []), t])
    const [top, bottom] = [...rows.values()]
    expect(top).toHaveLength(3)
    expect(bottom).toHaveLength(2)
    const mid = (r: TileRect[]) => (Math.min(...r.map((t) => t.x)) + Math.max(...r.map((t) => t.x + t.w))) / 2
    expect(near(mid(bottom), WIDE.width / 2)).toBe(true)
    expect(near(mid(top), WIDE.width / 2)).toBe(true)
  })

  it("principal a la izquierda: secundarios alineados arriba, consecutivos, iguales y con gap pequeño", () => {
    for (const n of [3, 4, 5]) {
      const p = planLayout(keys(n), "kick:b", "side", DESK)
      sane(p, DESK)
      const main = p.tiles["kick:b"]
      const others = keys(n).filter((k) => k !== "kick:b").map((k) => p.tiles[k])
      expect(near(others[0].y, main.y)).toBe(true)
      others.forEach((o, i) => {
        expect(o.x).toBeGreaterThanOrEqual(main.x + main.w + GAP - 0.5)
        expect(near(o.w, others[0].w)).toBe(true)
        if (i > 0) expect(near(o.y - (others[i - 1].y + others[i - 1].h), GAP)).toBe(true)
      })
      expect(others[0].w).toBeLessThan(main.w)
    }
  })

  it("principal arriba: secundarios en una franja centrada bajo el principal, juntos y del mismo tamaño", () => {
    for (const n of [3, 4, 6]) {
      const p = planLayout(keys(n), "twitch:a", "bottom", DESK)
      sane(p, DESK)
      const main = p.tiles["twitch:a"]
      const others = keys(n).filter((k) => k !== "twitch:a").map((k) => p.tiles[k])
      expect(near(others[0].y, main.y + main.h + GAP)).toBe(true)
      // Filas de la franja (ciclo 9: con el mínimo de 534 px caben 2 por fila; 3 secundarios → 2 + 1).
      const rows = new Map<number, TileRect[]>()
      for (const o of others) {
        expect(near(o.w, others[0].w)).toBe(true)
        rows.set(Math.round(o.y), [...(rows.get(Math.round(o.y)) ?? []), o])
      }
      if (n <= 3) expect(rows.size).toBe(1)
      for (const row of rows.values()) {
        row.slice(1).forEach((o, i) => expect(near(o.x - (row[i].x + row[i].w), GAP)).toBe(true))
        const mid = (row[0].x + row[row.length - 1].x + row[row.length - 1].w) / 2
        expect(near(mid, DESK.width / 2)).toBe(true)
      }
      expect(near(cx(main), DESK.width / 2)).toBe(true)
      expect(main.w).toBeGreaterThan(others[0].w)
    }
  })

  it("escritorio: ningún reproductor baja del mínimo oficial de Twitch (400 × 300 px, en 16:9)", () => {
    for (const l of MULTISTREAM_LAYOUTS)
      for (const n of [2, 3, 4, 6, 9]) {
        const p = planLayout([...keys(5), "twitch:f", "kick:g", "youtube:@h", "twitch:i"].slice(0, n), null, l, DESK)
        sane(p, DESK)
        for (const t of Object.values(p.tiles)) {
          expect(t.w).toBeGreaterThanOrEqual(MIN_TILE_WIDTH - 0.5)
          expect(t.w).toBeGreaterThanOrEqual(400)
          expect(t.h).toBeGreaterThanOrEqual(300 - 0.5)
          expect(Math.abs(t.w / t.h - 16 / 9)).toBeLessThan(0.01) // sin deformar el video
        }
      }
  })

  it("móvil: una columna a todo el ancho en todos los modos (lo más cercano al mínimo de Twitch)", () => {
    const g = planLayout(keys(2), null, "grid", PHONE, { narrow: true })
    sane(g, PHONE)
    expect(Object.values(g.tiles).every((t) => near(t.w, PHONE.width))).toBe(true)
    const side = planLayout(keys(4), "twitch:a", "side", PHONE, { narrow: true })
    sane(side, PHONE)
    expect(near(side.tiles["twitch:a"].w, PHONE.width)).toBe(true)
    for (const l of MULTISTREAM_LAYOUTS) {
      const three = planLayout(keys(3), "twitch:a", l, PHONE, { narrow: true })
      expect(Object.values(three.tiles).every((t) => near(t.w, PHONE.width) && near(t.x, 0))).toBe(true)
      expect(three.tiles["twitch:a"].y).toBe(0) // principal primero
    }
  })

  it("cambiar de modo o de principal no cambia el conjunto de reproductores", () => {
    const order = keys(4)
    const a = planLayout(order, "twitch:a", "grid", DESK)
    const b = planLayout(order, "twitch:d", "bottom", DESK)
    expect(Object.keys(a.tiles).sort()).toEqual(Object.keys(b.tiles).sort())
  })
})

describe("REQ-RF-MS-12 selección y actualización dinámica", () => {
  it("selección inicial: el principal pedido y luego el resto, hasta el máximo", () => {
    expect(initialSelection(keys(5), "youtube:@c", 4)).toEqual({ primary: "youtube:@c", selected: ["youtube:@c", "twitch:a", "kick:b", "twitch:d"] })
    expect(initialSelection(keys(2), "kick:ya_no", 4)).toEqual({ primary: "twitch:a", selected: ["twitch:a", "kick:b"] })
    expect(initialSelection([], "twitch:a", 4)).toEqual({ primary: null, selected: [] })
  })

  it("una transmisión que termina sale de la selección; las nuevas no se agregan solas", () => {
    expect(reconcileSelection(["twitch:a", "kick:b"], "kick:b", ["twitch:a", "youtube:@c"])).toEqual({ selected: ["twitch:a"], primary: "twitch:a" })
    expect(reconcileSelection(["twitch:a"], "twitch:a", [])).toEqual({ selected: [], primary: null })
  })
})

describe("OBS-03 — cuadrícula que prioriza el ancho (2, 3 y 4 transmisiones)", () => {
  // Escenario típico con el panel de selección: ~1100 px de ancho y ~700 px de alto.
  const STAGE = { width: 1100, height: 700 }
  const rowsOf = (p: LayoutPlan) => {
    const m = new Map<number, TileRect[]>()
    for (const t of Object.values(p.tiles)) m.set(Math.round(t.y), [...(m.get(Math.round(t.y)) ?? []), t])
    return [...m.values()]
  }
  it("2 transmisiones: lado a lado (antes quedaban apiladas en una columna)", () => {
    for (const box of [STAGE, DESK]) {
      const p = planLayout(keys(2), null, "grid", box)
      sane(p, box)
      const rows = rowsOf(p)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toHaveLength(2)
      const total = rows[0].reduce((a, t) => a + t.w, 0) + GAP
      expect(near(total, box.width)).toBe(true) // usa todo el ancho
    }
  })
  it("3 transmisiones: 2 + 1 centrado; 4: 2×2; todos del mismo tamaño", () => {
    const p3 = planLayout(keys(3), null, "grid", STAGE)
    const r3 = rowsOf(p3)
    expect(r3.map((r) => r.length)).toEqual([2, 1])
    expect(near(cx(r3[1][0]), STAGE.width / 2)).toBe(true)
    const p4 = planLayout(keys(4), null, "grid", STAGE)
    expect(rowsOf(p4).map((r) => r.length)).toEqual([2, 2])
    const ws = Object.values(p4.tiles).map((t) => t.w)
    expect(Math.max(...ws) - Math.min(...ws)).toBeLessThan(0.5)
    sane(p3, STAGE)
    sane(p4, STAGE)
  })
  it("sin ancho para dos reproductores de 534 px: una columna (vertical); móvil: una columna", () => {
    const tight = { width: 900, height: 700 }
    expect(rowsOf(planLayout(keys(2), null, "grid", tight))).toHaveLength(2)
    const phone = planLayout(keys(3), null, "grid", PHONE, { narrow: true })
    expect(rowsOf(phone)).toHaveLength(3)
  })
  it("nunca baja del mínimo oficial de ancho en escritorio", () => {
    for (let n = 2; n <= 9; n++) for (const w of [1100, 1400, 1920]) {
      const p = planLayout(keys(Math.min(n, 6)), null, "grid", { width: w, height: 700 })
      for (const t of Object.values(p.tiles)) expect(t.w).toBeGreaterThanOrEqual(MIN_TILE_WIDTH - 0.5)
    }
  })
})
