import { NextRequest, NextResponse } from "next/server"
import { getEventConfig, getEventPhase } from "@/constants/events"
import { getAdminClosureSecret, isBearerAuthorized } from "@/lib/adminAuth"
import { drawEventKey } from "@/lib/challenges"
import { approveBaseline, BaselineError, getBaselineSummary, resolveParticipantBaseline } from "@/lib/ops/baseline"
import { executeSnapshotJob, jobResponseBody } from "@/lib/ops/jobs"
import { getOpsRepository, isOpsWritable, JobInfrastructureError } from "@/lib/ops/service"
import type { SoloQSnapshot } from "@/types/Closure"
import { validateManualSoloQ } from "@/lib/closure/service"

/**
 * RF-C7-04 / RF-C7-09 — Línea base del torneo (procedimiento manual, sin login).
 * Authorization: Bearer <ADMIN_CLOSURE_SECRET> (secreto administrativo exclusivo del torneo; falla
 * cerrado). Separada del cierre del ciclo 6: no modifica tournament_closures.
 *
 *   GET                                          → estado por participante (sin PUUID).
 *   POST { action: "capture" }                   → ejecuta el snapshot (intenta pendientes y errores).
 *   POST { action: "resolve", gameName, tagLine, soloQ | null, evidence, actor } → resolución con evidencia.
 *   POST { action: "approve", actor, confirm: true } → aprueba y BLOQUEA (repetirlo no cambia nada).
 */
export const dynamic = "force-dynamic"
export const maxDuration = 300
const NO_STORE = { "Cache-Control": "no-store" }
const MAX_BODY_BYTES = 8 * 1024
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

function guard(req: NextRequest): NextResponse | null {
  if (!isBearerAuthorized(req, [getAdminClosureSecret()])) return json({ error: "No autorizado" }, 401)
  if (!isOpsWritable()) return json({ error: "No disponible en este entorno." }, 503)
  return null
}

function handleError(err: unknown) {
  if (err instanceof BaselineError) return json({ error: err.message, details: err.details ?? null }, err.status)
  if (err instanceof JobInfrastructureError) return json({ error: "No se pudo coordinar la ejecución (base de datos no disponible)." }, 503)
  console.error("[baseline] Error inesperado", err instanceof Error ? err.name : "desconocido")
  return json({ error: "No se pudo completar la operación. Es seguro repetirla." }, 500)
}

function parseSoloQ(v: unknown): SoloQSnapshot | null | "invalid" {
  if (v === null) return null
  if (typeof v !== "object" || Array.isArray(v)) return "invalid"
  const o = v as Record<string, unknown>
  return { tier: String(o.tier ?? "").toUpperCase(), rank: String(o.rank ?? ""), lp: Number(o.lp), wins: Number(o.wins), losses: Number(o.losses) }
}

export async function GET(req: NextRequest) {
  const denied = guard(req)
  if (denied) return denied
  try {
    return json(await getBaselineSummary(getOpsRepository(), drawEventKey(getEventConfig())))
  } catch (err) {
    return handleError(err)
  }
}

export async function POST(req: NextRequest) {
  const denied = guard(req)
  if (denied) return denied
  const text = await req.text()
  if (text.length > MAX_BODY_BYTES) return json({ error: "Solicitud demasiado grande." }, 413)
  let body: Record<string, unknown>
  try {
    const parsed: unknown = text ? JSON.parse(text) : {}
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error()
    body = parsed as Record<string, unknown>
  } catch {
    return json({ error: "JSON inválido." }, 400)
  }
  const cfg = getEventConfig()
  const repo = getOpsRepository()
  const eventKey = drawEventKey(cfg)
  const now = Date.now()
  try {
    switch (body.action) {
      case "capture": {
        if (getEventPhase(now, cfg) !== "active") return json({ error: "La línea base se captura durante el torneo (desde el inicio)." }, 409)
        const result = await executeSnapshotJob({ cfg, source: "manual", deadlineMs: now + (maxDuration - 30) * 1000, repo })
        const { status, body: out } = jobResponseBody("snapshot", result)
        return json({ ...out, baseline: await getBaselineSummary(repo, eventKey) }, status)
      }
      case "resolve": {
        const soloQ = parseSoloQ(body.soloQ)
        if (soloQ === "invalid" || typeof body.gameName !== "string" || typeof body.tagLine !== "string" || typeof body.evidence !== "string") {
          return json({ error: "Datos incompletos (gameName, tagLine, soloQ o null, evidence, actor)." }, 400)
        }
        const invalid = validateManualSoloQ(soloQ)
        if (invalid) return json({ error: invalid }, 400)
        return json(await resolveParticipantBaseline(repo, eventKey, {
          gameName: body.gameName.slice(0, 64), tagLine: body.tagLine.slice(0, 16), soloQ, evidence: body.evidence,
          actor: typeof body.actor === "string" ? body.actor : "",
        }, now))
      }
      case "approve":
        if (body.confirm !== true) return json({ error: "La aprobación requiere «confirm»: true." }, 400)
        return json(await approveBaseline(repo, eventKey, typeof body.actor === "string" ? body.actor : "", now))
      default:
        return json({ error: "Acción desconocida (capture, resolve, approve)." }, 400)
    }
  } catch (err) {
    return handleError(err)
  }
}
