import type { IngestReport } from "@/types/Ingest"
import type { JobOutcome } from "@/types/Ops"

/**
 * RF-C7-02 — Resultado registrable de una ingesta (scheduled_job_runs). La ingesta en sí es
 * `runIngestion` (incremental, sin duplicados, solo el periodo y la cola 420, recupera pendientes,
 * continúa con otros participantes ante errores y corta antes del deadline).
 */
export function ingestOutcome(r: IngestReport): JobOutcome {
  const summary = {
    status: r.status,
    phase: r.phase,
    participants: { total: r.participants.total, processed: r.participants.processed, failed: r.participants.failed, pending: r.participants.pending.length },
    matches: { listed: r.matches.listed, inserted: r.matches.inserted, duplicatesSkipped: r.matches.duplicatesSkipped, recoverableFailures: r.matches.recoverableFailures, pending: r.matches.pending },
    incomplete: r.incomplete,
    syncStatus: r.syncStatus ?? null,
    durationMs: r.durationMs,
    // Ciclo 9: consumo de Riot (presupuesto compartido) y detección en vivo.
    riot: r.riot ?? null,
    live: r.live ?? null,
  }
  if (r.aborted) return { status: "failed", errorCode: "riot_key_invalid", summary }
  if (r.incomplete) return { status: "incomplete", errorCode: "deadline", summary }
  if (r.participants.failed > 0 || r.matches.recoverableFailures > 0) return { status: "incomplete", errorCode: "partial", summary }
  return { status: "success", errorCode: null, summary }
}
