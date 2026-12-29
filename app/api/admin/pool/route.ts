import { NextRequest, NextResponse } from "next/server"
import { getEventConfig } from "@/constants/events"
import { getAdminClosureSecret, isBearerAuthorized } from "@/lib/adminAuth"
import { drawEventKey } from "@/lib/challenges"
import { countConfirmed, freezePool, PoolError, toPublicPool } from "@/lib/ops/pool"
import { getOpsRepository, isOpsWritable } from "@/lib/ops/service"

/**
 * RF-C7-05 / RF-C7-09 — Congelamiento del pozo (procedimiento manual, sin login).
 * Authorization: Bearer <ADMIN_CLOSURE_SECRET> (secreto administrativo exclusivo del torneo; falla
 * cerrado).
 *
 *   GET                                           → pozo actual (congelado o calculado) y quién/cuándo.
 *   POST { action: "freeze", actor, confirm: true, notes? } → congela (idempotente: repetirlo no cambia nada).
 */
export const dynamic = "force-dynamic"
const NO_STORE = { "Cache-Control": "no-store" }
const MAX_BODY_BYTES = 4 * 1024
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })

function guard(req: NextRequest): NextResponse | null {
  if (!isBearerAuthorized(req, [getAdminClosureSecret()])) return json({ error: "No autorizado" }, 401)
  if (!isOpsWritable()) return json({ error: "No disponible en este entorno." }, 503)
  return null
}

export async function GET(req: NextRequest) {
  const denied = guard(req)
  if (denied) return denied
  try {
    const repo = getOpsRepository()
    const cfg = getEventConfig()
    const frozen = await repo.getPool(drawEventKey(cfg))
    const confirmed = countConfirmed(await repo.listPoolCandidates())
    return json({ pool: toPublicPool(frozen, confirmed), frozenBy: frozen?.frozenBy ?? null, method: frozen?.method ?? null, confirmedNow: confirmed })
  } catch (err) {
    console.error("[pool] No se pudo leer el pozo", err instanceof Error ? err.name : "desconocido")
    return json({ error: "No se pudo leer el pozo (¿migración del ciclo 7 sin aplicar?)." }, 500)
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
  if (body.action !== "freeze") return json({ error: "Acción desconocida (freeze)." }, 400)
  if (body.confirm !== true) return json({ error: "El congelamiento requiere «confirm»: true." }, 400)
  try {
    const result = await freezePool({
      repo: getOpsRepository(), cfg: getEventConfig(), actor: typeof body.actor === "string" ? body.actor : "",
      notes: typeof body.notes === "string" ? body.notes : null, nowMs: Date.now(),
    })
    return json({ alreadyFrozen: result.alreadyFrozen, pool: toPublicPool(result.pool, result.pool.participants), frozenBy: result.pool.frozenBy })
  } catch (err) {
    if (err instanceof PoolError) return json({ error: err.message }, err.status)
    console.error("[pool] No se pudo congelar el pozo", err instanceof Error ? err.name : "desconocido")
    return json({ error: "No se pudo congelar el pozo. Es seguro repetirlo." }, 500)
  }
}
