import { emptyMemoryOps, memoryOpsRepository, type MemoryOpsState, type OpsParticipant, type PoolCandidate } from "./repository"

/** Solo pruebas: repositorio operativo en memoria con reloj y participantes controlables. */
export function makeMemoryOps(opts: { now?: number; participants?: OpsParticipant[]; candidates?: PoolCandidate[] } = {}) {
  const state: MemoryOpsState = emptyMemoryOps()
  const ctl = {
    now: opts.now ?? Date.parse("2027-01-20T12:00:00-03:00"),
    participants: opts.participants ?? [],
    candidates: opts.candidates ?? [],
  }
  const repo = memoryOpsRepository(() => state, { now: () => ctl.now, participants: () => ctl.participants, poolCandidates: () => ctl.candidates })
  return { repo, state, ctl }
}

export function participant(id: string, extra: Partial<OpsParticipant> = {}): OpsParticipant {
  return { id, alias: `Alias ${id}`, gameName: `Game${id}`, tagLine: "LAS", region: "LAS", puuid: `puuid-${id}`, ...extra }
}
