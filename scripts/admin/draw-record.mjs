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
