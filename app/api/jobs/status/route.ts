import { NextRequest, NextResponse } from "next/server"
import { getEventConfig } from "@/constants/events"
import { getSchedulerSecret, isBearerAuthorized } from "@/lib/adminAuth"
import { getOpsRepository, isOpsWritable } from "@/lib/ops/service"
import { buildOpsStatus } from "@/lib/ops/status"

/**
 * RF-C7-08 — Estado de los trabajos programados (protegido: SCHEDULER_SECRET o SNAPSHOT_SECRET).
 * Sin datos sensibles: conteos, estados, horas, códigos de error, lease, capturas, línea base,
 * pozo y alertas. Nunca PUUID, secretos ni respuestas de Riot.
 */
export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }

export async function GET(req: NextRequest) {
  if (!isBearerAuthorized(req, [getSchedulerSecret(), process.env.SNAPSHOT_SECRET])) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
  }
  if (!isOpsWritable()) return NextResponse.json({ error: "No disponible en este entorno." }, { status: 503, headers: NO_STORE })
  try {
    const status = await buildOpsStatus(getOpsRepository(), getEventConfig(), Date.now())
    return NextResponse.json(status, { headers: NO_STORE })
  } catch (err) {
    console.error("[jobs/status] No se pudo leer el estado", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "No se pudo leer el estado operativo." }, { status: 500, headers: NO_STORE })
  }
}
