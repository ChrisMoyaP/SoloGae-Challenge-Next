import { getEventConfig } from "@/constants/events"
import { drawEventKey } from "@/lib/challenges"
import { emptyMemoryClosure, memoryClosureRepository, type ClosureRepository } from "@/lib/closure/repository"
import { leagueEntries } from "./fetchInterceptor"
import { world } from "./store"

/**
 * RF-C6-14 — Cierre del torneo en el modo simulación: mismo contrato que Neon, en memoria.
 * "Restablecer simulación" y cada escenario lo reinician.
 */
export function mockClosureRepository(): ClosureRepository {
  return memoryClosureRepository(
    () => world().closure,
    () =>
      [...world().participants]
        .filter((p) => p.active)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((p) => ({ id: p.id, alias: p.alias, gameName: p.gameName, tagLine: p.tagLine, puuid: p.puuid, region: p.region })),
    () => drawEventKey(getEventConfig()),
  )
}

export function resetMockClosure() {
  world().closure = emptyMemoryClosure()
}

/**
 * Escenarios "Finalizado": la simulación parte con el rango definitivo YA capturado (lo que Riot
 * informa al cierre), pendiente de aprobación. Así se ven los resultados definitivos y los
 * empates por resolver sin repetir la captura a mano. Marcado como captura de simulación.
 */
export function autoCaptureMockClosure() {
  const cfg = getEventConfig()
  const state = emptyMemoryClosure()
  const nowIso = new Date().toISOString()
  state.record = { eventKey: drawEventKey(cfg), status: "capturing", eventEnd: cfg.end.toISOString(), startedAt: nowIso, approvedAt: null, approvedBy: null }
  for (const p of world().participants.filter((x) => x.active)) {
    const entry = leagueEntries(p)[0]
    state.standings.set(p.id, {
      participantId: p.id, status: "captured",
      soloQ: entry ? { tier: entry.tier, rank: entry.rank, lp: entry.leaguePoints, wins: entry.wins, losses: entry.losses } : null,
      lastMatchId: null, lastMatchEnd: null, observedAt: nowIso, capturedAt: nowIso,
      reason: "Simulación: captura automática del escenario.", evidence: null,
    })
  }
  world().closure = state
}
