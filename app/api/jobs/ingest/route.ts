import { NextRequest, NextResponse } from "next/server"
import { getEventConfig, getEventPhase, type EventConfig } from "@/constants/events"
import { hasQueryWindowClosed, hasQueryWindowOpened } from "@/constants/queryWindow"
import { getSchedulerSecret, isBearerAuthorized } from "@/lib/adminAuth"
import { executeIngestJob, jobResponseBody, parseJobSource } from "@/lib/ops/jobs"
import { isOpsWritable, JobInfrastructureError } from "@/lib/ops/service"

/**
 * RF-C7-02 — Ingesta incremental invocada por el planificador (Cloudflare Worker, cada 15 min).
 *
 * Authorization: Bearer <SCHEDULER_SECRET> (exclusivo del Worker) o <SNAPSHOT_SECRET> (uso manual,
 * igual que /api/ingest-matches). Falla cerrado. CRON_SECRET y ADMIN_CLOSURE_SECRET NO se aceptan.
 * Comparte el lease "ingest" con /api/ingest-matches (cron diario de Vercel): nunca corren dos a la vez.
 * La lógica es runIngestion (sin duplicados, solo el periodo y la cola 420, recupera pendientes,
 * continúa con otros participantes y corta antes del deadline de Vercel).
 *
 * Fuera de la ventana de consultas (queryWindow.ts) responde `skipped` sin tocar Riot ni la base. Tras el
 * cierre solo se omite al planificador: la organización aún puede recuperar partidas a mano.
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
    console.error("[jobs/ingest] Configuración del evento inválida", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "Configuración del evento inválida" }, { status: 500, headers: NO_STORE })
  }

  const startedAt = Date.now()
  const source = parseJobSource(req.headers.get("x-sologae-source"))
  if (!hasQueryWindowOpened(startedAt, cfg)) {
    return NextResponse.json({ job: "ingest", status: "skipped", phase: "before", message: "El torneo aún no comienza: no se consultó Riot." }, { headers: NO_STORE })
  }
  if (source === "scheduler" && hasQueryWindowClosed(startedAt, cfg)) {
    return NextResponse.json({ job: "ingest", status: "skipped", phase: getEventPhase(startedAt, cfg), message: "El torneo terminó: no se consultó Riot." }, { headers: NO_STORE })
  }
  try {
    const result = await executeIngestJob({
      cfg,
      source,
      deadlineMs: startedAt + maxDuration * 1000 - SAFETY_MARGIN_MS,
    })
    const { status, body } = jobResponseBody("ingest", result)
    return NextResponse.json(body, { status, headers: NO_STORE })
  } catch (err) {
    if (err instanceof JobInfrastructureError) {
      return NextResponse.json({ error: "No se pudo coordinar la ejecución (base de datos no disponible)." }, { status: 503, headers: NO_STORE })
    }
    console.error("[jobs/ingest] Error inesperado", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "Error interno durante la ingesta" }, { status: 500, headers: NO_STORE })
  }
}
