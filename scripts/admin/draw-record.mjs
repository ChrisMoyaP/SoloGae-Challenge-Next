// RF-72 — Registro inmutable del sorteo de El Constante en la tabla prize_draws.
// Un sorteo por categoría y periodo: ON CONFLICT DO NOTHING (nunca se sobrescribe ni se repite).

/**
 * @param {import("@neondatabase/serverless").NeonQueryFunction<false, false>} sql
 * @param {{ eventKey: string, result: { candidates: {gameName:string,tagLine:string,alias?:string}[], winner: {gameName:string,tagLine:string}, digest: string, method: string }, seed: string, drawnAt?: Date }} input
 * @returns {Promise<{ recorded: boolean }>}
 */
export async function recordConstantDraw(sql, { eventKey, result, seed, drawnAt = new Date() }) {
  const verification = `semilla="${seed}" · sha256=${result.digest} · índice=${result.candidates.findIndex(
    (c) => c.gameName === result.winner.gameName && c.tagLine === result.winner.tagLine,
  )} de ${result.candidates.length}`
  const rows = await sql`
    INSERT INTO prize_draws (category, event_key, candidates, winner_game_name, winner_tag_line, method, verification, drawn_at)
    VALUES ('constant', ${eventKey}, ${JSON.stringify(result.candidates)}::jsonb, ${result.winner.gameName},
            ${result.winner.tagLine}, ${result.method}, ${verification}, ${drawnAt.toISOString()})
    ON CONFLICT (category, event_key) DO NOTHING
    RETURNING id`
  return { recorded: rows.length > 0 }
}

// RF-120 / RF-122 (ciclo 5) — Resolución administrativa explícita y verificable de un empate
// que persiste tras todos los desempates en Campeón general o Perseverancia. Reutiliza la tabla
// prize_draws (categorías 'champion' y 'perseverance'): no requiere migración. Inmutable: una
// resolución por categoría y periodo (ON CONFLICT DO NOTHING). La organización la ejecuta a mano,
// una vez cerrado el torneo; este repositorio nunca la ejecuta contra una base real.
//
// La asignación central (src/lib/prizeAllocation.ts) solo la acepta si el ganador está entre los
// empatados definitivos que calcula el sitio.

const RESOLUTION_CATEGORIES = new Set(["champion", "perseverance"])

/**
 * @param {import("@neondatabase/serverless").NeonQueryFunction<false, false>} sql
 * @param {{ category: "champion" | "perseverance", eventKey: string, candidates: {gameName:string,tagLine:string,alias?:string}[], winner: {gameName:string,tagLine:string}, method: string, verification: string, resolvedAt?: Date }} input
 * @returns {Promise<{ recorded: boolean }>}
 */
export async function recordAdministrativeResolution(sql, { category, eventKey, candidates, winner, method, verification, resolvedAt = new Date() }) {
  if (!RESOLUTION_CATEGORIES.has(category)) throw new Error(`Categoría no admitida para resolución administrativa: ${category}`)
  if (candidates.length < 2) throw new Error("Una resolución administrativa requiere al menos dos empatados.")
  const inSet = candidates.some((c) => c.gameName === winner.gameName && c.tagLine === winner.tagLine)
  if (!inSet) throw new Error("El ganador debe estar entre los empatados.")
  if (!method.trim() || !verification.trim()) throw new Error("La resolución debe indicar método y verificación.")
  const rows = await sql`
    INSERT INTO prize_draws (category, event_key, candidates, winner_game_name, winner_tag_line, method, verification, drawn_at)
    VALUES (${category}, ${eventKey}, ${JSON.stringify(candidates)}::jsonb, ${winner.gameName},
            ${winner.tagLine}, ${method}, ${verification}, ${resolvedAt.toISOString()})
    ON CONFLICT (category, event_key) DO NOTHING
    RETURNING id`
  return { recorded: rows.length > 0 }
}
