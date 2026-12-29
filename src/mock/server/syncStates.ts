import type { MockParticipant } from "../../../mocks/types"
import type { SyncErrorCode } from "@/lib/syncStatusShared"
import { firstMidnightMs } from "@/mock/demo"
import { simNow, visibleMatches, world, type MockWorld } from "./store"

/**
 * RF-75 — Estados de sincronización simulados, reproducibles y derivados de la fecha simulada
 * (sin cambiar la semilla ni los JSON). La ingesta simulada "corre" a diario a las 09:00 UTC,
 * igual que el cron real (vercel.json). Casos:
 *  - p13 Hierro Nocturno: entre los días 10 y 13 la ingesta deja partidas pendientes
 *    (detail_pending): coincide con sus partidas recuperadas tardíamente.
 *  - p11 Umbral 100: desde el día 25, Riot no entrega su lista de partidas (list_failed) →
 *    queda desactualizado (> 26 h sin éxito).
 *  - p20 Recién Llegado: su cuenta no se pudo identificar (puuid_unresolved), nunca sincronizó.
 *  - El resto: sincronizado en la última ejecución.
 */
const DAY = 86_400_000
const RUN_UTC_HOUR = 9

export interface MockSyncRow {
  attemptMs: number
  successMs: number | null
  error: SyncErrorCode | null
}

function keyOf(p: MockParticipant): string | null {
  return /^sim-puuid-(p\d+)-/.exec(p.puuid ?? "")?.[1] ?? null
}

/** Última ejecución diaria (09:00 UTC) en o antes de `ms`. */
function lastRun(ms: number): number {
  const d = new Date(ms)
  const run = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), RUN_UTC_HOUR)
  return run <= ms ? run : run - DAY
}

export function mockSyncFor(p: MockParticipant, w: MockWorld = world()): MockSyncRow | null {
  const now = simNow(w)
  const start = firstMidnightMs(Date.parse(w.data.event.start))
  const firstRun = lastRun(start) + DAY
  if (now < firstRun) return null
  const attempt = lastRun(now)
  const day = Math.floor((attempt - start) / DAY) // día del torneo (0 = primero)
  // El último éxito nunca es anterior a una partida ya guardada: si hubo ingesta después de la
  // fecha nominal del fallo, esa ingesta cuenta como el último éxito (coherencia con los datos).
  const lastIngested = (nominal: number) =>
    Math.min(attempt - 1, visibleMatches(w).reduce((max, m) => (m.participantId === p.id ? Math.max(max, Date.parse(m.ingestedAt)) : max), nominal))
  switch (keyOf(p)) {
    case "p13":
      if (day >= 10 && day < 13) return { attemptMs: attempt, successMs: lastIngested(firstRun + 9 * DAY), error: "detail_pending" }
      break
    case "p11":
      if (day >= 25) return { attemptMs: attempt, successMs: lastIngested(firstRun + 24 * DAY), error: "list_failed" }
      break
    case "p20":
      return { attemptMs: attempt, successMs: null, error: "puuid_unresolved" }
  }
  return { attemptMs: attempt, successMs: attempt, error: null }
}
