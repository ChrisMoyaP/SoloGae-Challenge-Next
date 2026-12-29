import { NextRequest, NextResponse } from "next/server"
import { getEventConfig, getEventPhase, type EventConfig } from "@/constants/events"
import { isBearerAuthorized } from "@/lib/adminAuth"
import { createJobRiotClient } from "@/lib/ingest/riotClient"
import { runIngestion } from "@/lib/ingest/runIngestion"
import { executeIngestJob } from "@/lib/ops/jobs"
import { JobInfrastructureError } from "@/lib/ops/service"

// Límite de la función en Vercel (segundos). 300 s es el máximo por defecto con Fluid
// Compute; si el plan admite menos, reducirlo (el presupuesto interno se ajusta solo).
export const maxDuration = 300
// Margen para responder antes de que Vercel corte la función.
const SAFETY_MARGIN_MS = 30_000

async function handle(req: NextRequest, secrets: (string | undefined)[], source: "vercel-cron" | "legacy-route") {
  if (!isBearerAuthorized(req, secrets)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let cfg: EventConfig
  try {
    cfg = getEventConfig()
  } catch (err) {
    console.error("[ingest-matches] Configuración del evento inválida", err)
    return NextResponse.json({ error: "Configuración del evento inválida" }, { status: 500 })
  }

  const startedAt = Date.now()
  const deadlineMs = startedAt + maxDuration * 1000 - SAFETY_MARGIN_MS

  try {
    // Antes del inicio runIngestion responde "skipped" sin tocar Riot ni la base: no se toma el lease.
    if (getEventPhase(startedAt, cfg) === "before") {
      const report = await runIngestion({ cfg, nowMs: startedAt, riot: createJobRiotClient(deadlineMs) })
      return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } })
    }
    // Ciclo 7: comparte el lease "ingest" con /api/jobs/ingest (Worker) y registra la ejecución.
    // El contrato (auth, cron de Vercel y forma del reporte) no cambia.
    const result = await executeIngestJob({ cfg, source, deadlineMs, riot: createJobRiotClient(deadlineMs) })
    if (result.kind === "busy") {
      return NextResponse.json(
        { status: "busy", message: "Otra ejecución de la ingesta está en curso: se omite.", leaseUntil: result.lease?.leaseUntil ?? null },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      )
    }
    if (!result.payload) return NextResponse.json({ error: "Error interno durante la ingesta" }, { status: 500 })
    return NextResponse.json(result.payload, { headers: { "Cache-Control": "no-store" } })
  } catch (err) {
    if (err instanceof JobInfrastructureError) {
      return NextResponse.json({ error: "No se pudo coordinar la ejecución" }, { status: 503 })
    }
    console.error("[ingest-matches] Error inesperado", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "Error interno durante la ingesta" }, { status: 500 })
  }
}

// Uso manual (scripts/ingest-matches.ps1, curl) con SNAPSHOT_SECRET.
export async function POST(req: NextRequest) {
  return handle(req, [process.env.SNAPSHOT_SECRET, process.env.CRON_SECRET], "legacy-route")
}

// Vercel Cron invoca por GET con Authorization: Bearer $CRON_SECRET.
export async function GET(req: NextRequest) {
  return handle(req, [process.env.SNAPSHOT_SECRET, process.env.CRON_SECRET], "vercel-cron")
}
