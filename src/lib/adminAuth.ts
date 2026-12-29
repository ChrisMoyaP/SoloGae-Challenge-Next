import { createHash, timingSafeEqual } from "node:crypto"
import type { NextRequest } from "next/server"

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest()
}

/** Comparación en tiempo constante (sobre hashes de igual largo). */
export function safeEqualSecret(provided: string, expected: string): boolean {
  return timingSafeEqual(digest(provided), digest(expected))
}

/**
 * Valida `Authorization: Bearer <token>` contra uno o más secretos de entorno.
 * Falla cerrado: si ningún secreto está configurado, ningún token es válido.
 * RF-62: la comparación es en tiempo constante.
 */
export function isBearerAuthorized(req: NextRequest, secrets: (string | undefined)[]): boolean {
  const configured = secrets.filter((s): s is string => typeof s === "string" && s.length > 0)
  if (configured.length === 0) {
    console.error("[adminAuth] Secreto de administración no configurado: se rechaza la solicitud.")
    return false
  }
  const auth = req.headers.get("authorization") ?? ""
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : ""
  if (token.length === 0) return false
  // Se evalúan todos los secretos (sin cortocircuito) para no filtrar cuál coincidió.
  let ok = false
  for (const secret of configured) ok = safeEqualSecret(token, secret) || ok
  return ok
}

/** Largo mínimo del secreto de importación: uno más corto se trata como no configurado. */
export const ADMIN_IMPORT_SECRET_MIN_LENGTH = 32

/**
 * RF-62 — Secreto EXCLUSIVO de las operaciones administrativas web (importador CSV).
 *
 * Separado de SNAPSHOT_SECRET/CRON_SECRET (procesos automáticos): filtrar uno no habilita
 * el otro. Solo servidor (nunca NEXT_PUBLIC_*). Si falta o es débil (< 32 caracteres) la
 * operación web queda BLOQUEADA (401), que es el estado por defecto.
 */
export function getAdminImportSecret(): string | undefined {
  const value = process.env.ADMIN_IMPORT_SECRET
  if (!value) return undefined
  if (value.length < ADMIN_IMPORT_SECRET_MIN_LENGTH) {
    console.error("[adminAuth] ADMIN_IMPORT_SECRET es demasiado corto: la importación web queda bloqueada.")
    return undefined
  }
  if (value === process.env.SNAPSHOT_SECRET || value === process.env.CRON_SECRET) {
    console.error("[adminAuth] ADMIN_IMPORT_SECRET no puede reutilizar un secreto de procesos automáticos: bloqueado.")
    return undefined
  }
  return value
}

/**
 * RF-C6-14 — Secreto EXCLUSIVO del cierre del torneo (captura, resolución y aprobación).
 * Mismas reglas que el de importación: solo servidor, al menos 32 caracteres y distinto de los
 * demás secretos. Si falta o es débil, el cierre web queda BLOQUEADO (401).
 */
export function getAdminClosureSecret(): string | undefined {
  const value = process.env.ADMIN_CLOSURE_SECRET
  if (!value) return undefined
  if (value.length < ADMIN_IMPORT_SECRET_MIN_LENGTH) {
    console.error("[adminAuth] ADMIN_CLOSURE_SECRET es demasiado corto: el cierre web queda bloqueado.")
    return undefined
  }
  const others = [process.env.SNAPSHOT_SECRET, process.env.CRON_SECRET, process.env.ADMIN_IMPORT_SECRET]
  if (others.some((o) => o && o === value)) {
    console.error("[adminAuth] ADMIN_CLOSURE_SECRET no puede reutilizar otro secreto: bloqueado.")
    return undefined
  }
  return value
}

/**
 * RF-C7-02 — Secreto EXCLUSIVO del planificador (Cloudflare Worker sologae-scheduler → /api/jobs/*).
 * Mismas reglas que el de cierre: solo servidor, al menos 32 caracteres y distinto de todos los
 * demás secretos (SNAPSHOT_SECRET, CRON_SECRET, ADMIN_IMPORT_SECRET, ADMIN_CLOSURE_SECRET). Si falta
 * o es débil queda deshabilitado (falla cerrado). No reemplaza a CRON_SECRET (cron de Vercel).
 */
export function getSchedulerSecret(): string | undefined {
  const value = process.env.SCHEDULER_SECRET
  if (!value) return undefined
  if (value.length < ADMIN_IMPORT_SECRET_MIN_LENGTH) {
    console.error("[adminAuth] SCHEDULER_SECRET es demasiado corto: el planificador queda bloqueado.")
    return undefined
  }
  const others = [process.env.SNAPSHOT_SECRET, process.env.CRON_SECRET, process.env.ADMIN_IMPORT_SECRET, process.env.ADMIN_CLOSURE_SECRET]
  if (others.some((o) => o && o === value)) {
    console.error("[adminAuth] SCHEDULER_SECRET no puede reutilizar otro secreto: bloqueado.")
    return undefined
  }
  return value
}
