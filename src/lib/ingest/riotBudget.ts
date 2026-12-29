import sql from "@/lib/db"
import { isMockServerEnabled } from "@/mock/guard"
import type { RateWindow } from "./riotClient"

/**
 * Ciclo 9 — Reserva atómica del presupuesto de Riot en Neon (tabla `riot_request_budget`,
 * scripts/sql/2027-02-c9-riot-budget.sql), compartida por todos los procesos e instancias.
 *
 * - Una reserva por solicitud, justo antes de enviarla: transacción con `pg_advisory_xact_lock` por host,
 *   que suma 1 en el segundo actual SOLO si la ventana corta (1 s) y la larga (120 s) lo permiten. Dos
 *   procesos simultáneos se serializan en el bloqueo: nunca consumen el mismo cupo.
 * - Reloj único: `now()` de la base (no el de cada instancia).
 * - Una ejecución interrumpida deja, como mucho, 1 reserva sin usar por proceso, que vence con la ventana
 *   (conservador: nunca cuenta de menos ni deja consumo más allá de 120 s).
 * - Sin la tabla (migración pendiente) o ante un error de la base:
 *   - entorno real: "blocked" → NO se consulta Riot; el trabajo se pospone y el error queda registrado
 *     (no se usa el limitador local como alternativa);
 *   - simulación (`isMockServerEnabled`): "unavailable" → rige el limitador en memoria del proceso.
 */
export type BudgetDecision = "granted" | "denied" | "unavailable" | "blocked"
export type RiotBudgetReserver = (host: string) => Promise<BudgetDecision>

const CLEANUP_EVERY = 50
let calls = 0

export function createRiotBudgetReserver(
  windows: RateWindow[],
  opts: { allowLocalFallback?: boolean } = {},
): RiotBudgetReserver | undefined {
  const allowLocalFallback = opts.allowLocalFallback ?? isMockServerEnabled()
  if (windows.length === 0) return undefined
  const sorted = [...windows].sort((a, b) => a.windowMs - b.windowMs)
  const short = sorted[0]
  const long = sorted[sorted.length - 1]
  let warned = false
  return async (host: string) => {
    try {
      const results = await sql.transaction((tx) => [
        tx`SELECT pg_advisory_xact_lock(hashtext(${`sologae:riot:${host}`}))`,
        tx`
          WITH w AS (
            SELECT COALESCE(SUM(used), 0) AS used_long,
                   COALESCE(SUM(used) FILTER (WHERE bucket > now() - make_interval(secs => ${short.windowMs / 1000})), 0) AS used_short
            FROM riot_request_budget
            WHERE host = ${host} AND bucket > now() - make_interval(secs => ${long.windowMs / 1000})
          )
          INSERT INTO riot_request_budget (host, bucket, used)
          SELECT ${host}, date_trunc('second', now()), 1 FROM w
          WHERE w.used_long < ${long.max} AND w.used_short < ${short.max}
          ON CONFLICT (host, bucket) DO UPDATE SET used = riot_request_budget.used + 1
          RETURNING used
        `,
      ])
      if (++calls % CLEANUP_EVERY === 0) {
        await sql`DELETE FROM riot_request_budget WHERE bucket < now() - interval '15 minutes'`.catch(() => undefined)
      }
      return (results[1] as unknown[]).length > 0 ? "granted" : "denied"
    } catch (err) {
      const code = (err as { code?: string })?.code
      const cause = code === "42P01" ? "tabla riot_request_budget inexistente (migración pendiente)" : `error de base de datos${code ? ` ${code}` : ""}`
      if (allowLocalFallback) {
        if (!warned) {
          warned = true
          console.warn(`[riot-budget] Simulación: presupuesto compartido no disponible (${cause}); rige el límite del proceso.`)
        }
        return "unavailable"
      }
      console.error(`[riot-budget] Presupuesto compartido no disponible (${cause}): consultas a Riot detenidas, el trabajo se pospone.`)
      return "blocked"
    }
  }
}
