/** RF-82 — Rol principal del ranking calculado desde partidas agregadas por posición. */

/**
 * Rol más jugado. Empate: la posición jugada más recientemente (mismo resultado que el cálculo
 * anterior, que contaba las partidas en orden de fecha descendente con un orden estable).
 */
export function mainRole(groups: { team_position: string | null; games: number; last_ts: number | string }[]): string | null {
  let best: { pos: string; games: number; last: number } | null = null
  for (const g of groups) {
    if (!g.team_position) continue
    const last = Number(g.last_ts)
    if (!best || g.games > best.games || (g.games === best.games && last > best.last)) best = { pos: g.team_position, games: g.games, last }
  }
  return best?.pos ?? null
}
