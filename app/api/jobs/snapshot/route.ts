import { NextRequest, NextResponse } from "next/server"
import { getEventConfig, getEventPhase, type EventConfig } from "@/constants/events"
import { getSchedulerSecret, isBearerAuthorized } from "@/lib/adminAuth"
import { executeSnapshotJob, jobResponseBody, parseJobSource } from "@/lib/ops/jobs"
import { isOpsWritable, JobInfrastructureError } from "@/lib/ops/service"

/**
 * RF-C7-03 / RF-C7-04 — Snapshot de rango cada 30 min (Cloudflare Worker).
 *
 * - rank_snapshots: mismo comportamiento diario que /api/snapshot (último valor del día; el día de
 *   inicio no se sobrescribe).
 * - rank_snapshot_captures: una captura por participante y franja de 30 min (sin duplicados).
 * - Línea base: intento automático desde el inicio hasta su aprobación (solo pendientes).
 * Authorization: Bearer <SCHEDULER_SECRET> o <SNAPSHOT_SECRET>. Comparte el lease "snapshot" con
 * /api/snapshot. Fuera de la fase activa responde `skipped` sin consultar Riot ni la base.
 */
export const dynamic = "force-dynamic"
export const maxDuration = 300
const SAFETY_MARGIN_MS = 30_000
const NO_STORE = { "Cache-Control": "no-store" }

export async function POST(req: NextRequest) {
  if (!isBearerAuthorized(req, [getSchedulerSecret(), process.env.SNAPSHOT_SECRET])) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
  }
  if (!isOpsWritable()) return NextResponse.json({ error: "No disponible en este entorno." }, { status: 503, headers: NO_STORE })

  let cfg: EventConfig
  try {
    cfg = getEventConfig()
  } catch (err) {
    console.error("[jobs/snapshot] Configuración del evento inválida", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "Configuración del evento inválida" }, { status: 500, headers: NO_STORE })
  }

  const startedAt = Date.now()
  const phase = getEventPhase(startedAt, cfg)
  if (phase !== "active") {
    return NextResponse.json(
      { job: "snapshot", status: "skipped", phase, message: phase === "before" ? "El torneo aún no comienza." : "El torneo terminó: no se registran snapshots." },
      { headers: NO_STORE },
    )
  }
  try {
    const result = await executeSnapshotJob({
      cfg,
      source: parseJobSource(req.headers.get("x-sologae-source")),
      deadlineMs: startedAt + maxDuration * 1000 - SAFETY_MARGIN_MS,
    })
    const { status, body } = jobResponseBody("snapshot", result)
    return NextResponse.json(body, { status, headers: NO_STORE })
  } catch (err) {
    if (err instanceof JobInfrastructureError) {
      return NextResponse.json({ error: "No se pudo coordinar la ejecución (base de datos no disponible)." }, { status: 503, headers: NO_STORE })
    }
    console.error("[jobs/snapshot] Error inesperado", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "Error interno durante el snapshot" }, { status: 500, headers: NO_STORE })
  }
}
