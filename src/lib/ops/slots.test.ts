import { describe, expect, it } from "vitest"
import { SLOT_MS, slotEventDate, slotIso, slotStartMs, slotsBetween } from "./slots"

describe("REQ-RF-C7-03 franjas de 30 minutos", () => {
  it("piso a :00 o :30 (UTC)", () => {
    expect(slotIso(Date.parse("2027-01-20T15:44:59.999Z"))).toBe("2027-01-20T15:30:00.000Z")
    expect(slotIso(Date.parse("2027-01-20T15:30:00.000Z"))).toBe("2027-01-20T15:30:00.000Z")
    expect(slotIso(Date.parse("2027-01-20T15:29:59.999Z"))).toBe("2027-01-20T15:00:00.000Z")
    expect(slotStartMs(SLOT_MS * 3 + 1)).toBe(SLOT_MS * 3)
  })

  it("dos ejecuciones dentro de la misma franja comparten clave (no duplican)", () => {
    const a = Date.parse("2027-01-20T12:05:00-03:00")
    const b = Date.parse("2027-01-20T12:29:00-03:00")
    expect(slotIso(a)).toBe(slotIso(b))
    expect(slotIso(a)).not.toBe(slotIso(Date.parse("2027-01-20T12:30:00-03:00")))
  })

  it("la franja coincide con :00/:30 de Chile (desfase de horas completas)", () => {
    // Verano (UTC−3) y invierno (UTC−4).
    expect(slotIso(Date.parse("2027-01-15T00:10:00-03:00"))).toBe("2027-01-15T03:00:00.000Z")
    expect(slotIso(Date.parse("2027-07-15T00:40:00-04:00"))).toBe("2027-07-15T04:30:00.000Z")
  })

  it("cambio de fecha: 23:59 y 00:00 de Chile caen en días distintos", () => {
    expect(slotEventDate(Date.parse("2027-01-15T23:59:00-03:00"))).toBe("2027-01-15")
    expect(slotEventDate(Date.parse("2027-01-16T00:00:00-03:00"))).toBe("2027-01-16")
    expect(slotEventDate(Date.parse("2027-01-15T02:30:00Z"))).toBe("2027-01-14")
  })

  it("DST en America/Santiago: el día del cambio tiene 50 o 46 franjas, sin huecos ni solapes", () => {
    // Se cuentan las franjas por día de Chile (según la base de zonas horarias), sin suponer la fecha exacta.
    const perDay = (fromIso: string, days: number) => {
      const counts = new Map<string, number>()
      const from = Date.parse(fromIso)
      for (let t = from; t < from + days * 86_400_000; t += SLOT_MS) {
        const d = slotEventDate(t)
        counts.set(d, (counts.get(d) ?? 0) + 1)
      }
      return [...counts.values()].slice(1, -1) // descarta días parciales de los extremos
    }
    const april = perDay("2026-04-01T12:00:00Z", 10) // fin del horario de verano (día de 25 h)
    const september = perDay("2026-09-01T12:00:00Z", 10) // inicio del horario de verano (día de 23 h)
    expect(april.filter((n) => n === 50)).toHaveLength(1)
    expect(april.filter((n) => n !== 48 && n !== 50)).toHaveLength(0)
    expect(september.filter((n) => n === 46)).toHaveLength(1)
    expect(september.filter((n) => n !== 48 && n !== 46)).toHaveLength(0)
  })

  it("cobertura: inicio/fin del torneo (32 días × 48 franjas)", () => {
    expect(slotsBetween(Date.parse("2027-01-15T00:00:00-03:00"), Date.parse("2027-02-16T00:00:00-03:00"))).toBe(32 * 48)
    expect(slotsBetween(10, 10)).toBe(0)
    expect(slotsBetween(0, 1)).toBe(1)
  })
})
