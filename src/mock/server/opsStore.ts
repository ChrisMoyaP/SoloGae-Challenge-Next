import { emptyMemoryOps, memoryOpsRepository, type OpsRepository } from "@/lib/ops/repository"
import { simNow, world } from "./store"

/**
 * Ciclo 7 — Operación automática en el modo simulación (y lectura en DEMO): mismo contrato que
 * Neon, en memoria y con el reloj simulado. "Restablecer simulación" lo reinicia.
 */
export function mockOpsRepository(): OpsRepository {
  return memoryOpsRepository(() => world().ops, {
    now: () => simNow(),
    participants: () =>
      [...world().participants]
        .filter((p) => p.active)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((p) => ({ id: p.id, alias: p.alias, gameName: p.gameName, tagLine: p.tagLine, puuid: p.puuid, region: p.region })),
    // Todas las inscripciones (sin filtrar por visibilidad), igual que la consulta real.
    poolCandidates: () => world().participants.map((p) => ({ competitionStatus: p.competitionStatus, twitchUsername: p.twitchUsername })),
  })
}

export function resetMockOps() {
  world().ops = emptyMemoryOps()
}
