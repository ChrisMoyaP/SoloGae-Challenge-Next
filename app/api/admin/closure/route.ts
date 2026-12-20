import { NextRequest, NextResponse } from "next/server"
import { getEventConfig } from "@/constants/events"
import { getAdminClosureSecret, isBearerAuthorized } from "@/lib/adminAuth"
import {
  approveClosure, ClosureError, getClosureRepository, getClosureSummary, resolveStanding, runCapture,
} from "@/lib/closure/service"
import type { SoloQSnapshot } from "@/types/Closure"

/**
 * RF-C6-14 / RF-C6-15 — Cierre del torneo (decisión D2: procedimiento manual de la organización).
 * Requiere Authorization: Bearer <ADMIN_CLOSURE_SECRET> (secreto exclusivo; falla cerrado).
 *
 *   GET                                   → estado del cierre y de cada participante.
 *   POST { action: "capture" }            → captura (repetible; continúa donde quedó).
 *   POST { action: "resolve", gameName, tagLine, soloQ | null, evidence } → resolución con evidencia.
 *   POST { action: "preview" }            → ganadores calculados con el rango capturado (sin guardar).
 *   POST { action: "approve", actor, confirm: true } → aprueba y congela (repetirlo no cambia nada).
 *
 * Nunca devuelve PUUID ni evidencias. El límite de solicitudes lo aplica middleware.ts.
 */
export const dynamic = "force-dynamic"
export const maxDuration = 60
const NO_STORE = { "Cache-Control": "no-store" }
const MAX_BODY_BYTES = 8 * 1024

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

function guard(req: NextRequest) {
  if (!isBearerAuthorized(req, [getAdminClosureSecret()])) return json({ error: "No autorizado" }, 401)
  const repo = getClosureRepository()
  if (!repo) return json({ error: "El cierre no está disponible en este entorno." }, 503)
  return repo
}

function handleError(err: unknown) {
  if (err instanceof ClosureError) return json({ error: err.message, details: err.details ?? null }, err.status)
  console.error("[closure] Error inesperado", err instanceof Error ? err.name : "desconocido")
  return json({ error: "No se pudo completar la operación del cierre. Vuelve a intentarlo: es seguro repetirla." }, 500)
}

function parseSoloQ(v: unknown): SoloQSnapshot | null | "invalid" {
  if (v === null) return null
  if (typeof v !== "object" || Array.isArray(v)) return "invalid"
  const o = v as Record<string, unknown>
  return { tier: String(o.tier ?? ""), rank: String(o.rank ?? ""), lp: Number(o.lp), wins: Number(o.wins), losses: Number(o.losses) }
}

export async function GET(req: NextRequest) {
  const repo = guard(req)
  if (repo instanceof NextResponse) return repo
  try {
    return json(await getClosureSummary(repo, getEventConfig()))
  } catch (err) {
    return handleError(err)
  }
}

export async function POST(req: NextRequest) {
  const repo = guard(req)
  if (repo instanceof NextResponse) return repo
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
  try {
    switch (body.action) {
      case "capture": {
        const startedAt = Date.now()
        return json(await runCapture({ repo, cfg, deadlineMs: startedAt + (maxDuration - 10) * 1000 }))
      }
      case "resolve": {
        const soloQ = parseSoloQ(body.soloQ)
        if (soloQ === "invalid" || typeof body.gameName !== "string" || typeof body.tagLine !== "string" || typeof body.evidence !== "string") {
          return json({ error: "Datos de la resolución incompletos (gameName, tagLine, soloQ o null, evidence)." }, 400)
        }
        return json(await resolveStanding(repo, cfg, { gameName: body.gameName, tagLine: body.tagLine, soloQ, evidence: body.evidence }))
      }
      case "preview":
        return json(await approveClosure({ repo, cfg, actor: "", dryRun: true }))
      case "approve":
        if (body.confirm !== true) return json({ error: "La aprobación requiere «confirm»: true." }, 400)
        return json(await approveClosure({ repo, cfg, actor: typeof body.actor === "string" ? body.actor : "" }))
      default:
        return json({ error: "Acción desconocida (capture, resolve, preview, approve)." }, 400)
    }
  } catch (err) {
    return handleError(err)
  }
}
