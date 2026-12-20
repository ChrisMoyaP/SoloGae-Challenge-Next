import { test, expect, relevantErrors } from "./fixtures/test"

/**
 * RF-114 / RF-124 / RF-125 — Reglamento definitivo: decisiones confirmadas por la organización,
 * sin contradicciones con el texto anterior ni recuadros de "pendiente" ya resueltos.
 */
test.describe("REQ-RF-114 reglamento definitivo, REQ-RF-124 inscripción y pagos, REQ-RF-125 sin pendientes resueltos", () => {
  test("cuentas, fechas, inscripción, pagos, devoluciones, asignación y suspensiones", async ({ page, evidence, errorLog }) => {
    await page.goto("/reglamento")
    const main = page.locator("main")
    for (const text of [
      // RF-114 / RF-115
      "15 de enero de 2027, a las 00:00", "15 de febrero de 2027, hasta las 23:59:59", "32 días",
      "una sola cuenta de competición", "No hay Elo mínimo", "Maestro con 100 LP",
      "cuenta principal", "no hay validación automática",
      // Revisión contra el PDF (reemplaza "cuenta nueva o sin clasificar una temporada" de RF-C6-11, que no
      // correspondía a la regla de la organización): cuenta nueva recomendada, no obligatoria.
      "Se recomienda competir con una cuenta nueva, pero no es obligatorio", "Platino 1 o inferior", "con los participantes confirmados por la organización",
      "salvo aprobación expresa de la organización", "Está prohibido compartir la cuenta de competición",
      "No se permite cambiar la cuenta de competición",
      "Todos los servidores compatibles", "Un único ranking general",
      // RF-124
      "formulario oficial (Google Forms)", "No se aceptan inscripciones tardías", "transferencia bancaria", "PayPal",
      "no se publican en este sitio", "El pozo se confirma al inicio",
      "Retiro del participante antes del inicio", "Inscripción rechazada por la organización",
      "Cancelación del torneo antes del inicio", "Sin devolución",
      // RF-116 / RF-118 / RF-119 / RF-120 / RF-121 / RF-122 / RF-123
      "No hay mínimo de partidas con el campeón", "win rate exacto del torneo", "Nunca se decide por orden alfabético",
      "Quien lo gana no opta a ninguna otra categoría", "incluso las tres",
      // D7 / D8 (ciclo 6) reemplazan "Excluye al Top 1, al Top 2 y a quienes ganaron…" y "se suma al Campeón general".
      "candidatos definitivos", "Excluye al Top 1 y al Top 2",
      "Si ninguna de esas tres tiene ganador, el monto queda pendiente de resolución de la organización",
      "Mejor Racha, Especialista y Mejor KDA recibirían $40.000 cada uno",
      "Las partidas que comienzan durante una suspensión no cuentan", "no se borran",
    ]) {
      await expect(main).toContainText(text)
    }
    // Contradicciones del texto anterior eliminadas.
    for (const old of [
      "ni jugar un mínimo de partidas con él", "Cuando la organización lo solicite", "Decisiones pendientes",
      "Las horas exactas de inicio y cierre las confirmará", "Política de devoluciones.",
      // Ciclo 6: reglas reemplazadas.
      "debe ser una cuenta nueva", "temporada competitiva completa", "invitados", "no aportan al pozo", "Perseverancia", "penúltimo", "50 partidas válidas con ese mismo campeón", "101 partidas",
      "el monto se suma al Campeón general", "la organización informará cómo se distribuye",
    ]) {
      await expect(main).not.toContainText(old)
    }
    await expect(main.locator(".sg-legal-pending")).toHaveCount(0)
    // Sin datos bancarios publicados. «RUT» como palabra: el texto de juego limpio (ciclo 8) dice «disfrutar».
    await expect(main).not.toContainText(/\bRUT\b|N[°º] de cuenta|cuenta corriente|cuenta vista/i)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
    await page.locator("#inscripcion").scrollIntoViewIfNeeded()
    await evidence("reglamento-inscripcion-pagos")
    await page.locator("#asignacion").scrollIntoViewIfNeeded()
    await evidence("reglamento-asignacion")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
