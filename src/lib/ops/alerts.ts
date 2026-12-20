import { formatEventLongDateTime } from "@/constants/events"
import { isValidEmail } from "@/lib/contact/shared"
import { headerSafe, sendWithResend, type ContactConfig } from "@/lib/contact/server"
import type { JobName, JobRunRecord } from "@/types/Ops"
import type { AlertState } from "./repository"

/**
 * RF-C7-08 — Alertas operativas por correo (decisión D4).
 *
 * Criterios (nunca un correo por un error aislado):
 *  - `<job>:failures`   → K ejecuciones consecutivas fallidas (incluye errores de base de datos).
 *  - `<job>:incomplete` → K2 ejecuciones consecutivas sin éxito con trabajo pendiente acumulado
 *                         (incompletas por deadline o con participantes/partidas pendientes).
 *  - `riot:key_invalid` → Riot rechazó la clave (401/403) en 2 ejecuciones consecutivas del trabajo.
 * Límite de frecuencia: una alerta activa no se repite antes de ALERT_RESEND_MS. Consolidación: un
 * correo por evaluación con todas las alertas nuevas/recordatorios y recuperaciones. Recuperación:
 * se avisa una vez cuando la condición desaparece (solo si se había notificado).
 * Sin Resend o sin ALERT_EMAIL_TO: solo registro en logs (nunca falla la ejecución).
 */
export interface AlertConfig {
  consecutiveFailures: number
  incompleteStreak: number
  keyInvalidStreak: number
  resendMs: number
}

export const DEFAULT_ALERT_CONFIG: AlertConfig = {
  consecutiveFailures: 3,
  incompleteStreak: 4,
  keyInvalidStreak: 2,
  resendMs: 6 * 60 * 60_000,
}

export interface AlertItem {
  key: string
  detail: string
}

export interface AlertPlan {
  /** Estados a guardar. */
  updates: AlertState[]
  /** Alertas a notificar ahora (nuevas o recordatorio por límite de frecuencia cumplido). */
  firing: AlertItem[]
  /** Alertas recuperadas a notificar. */
  recovered: AlertItem[]
}

const JOB_LABEL: Record<JobName, string> = { ingest: "Ingesta de partidas", snapshot: "Snapshots de rango" }

/** Condiciones activas para un trabajo a partir de sus ejecuciones (más reciente primero). */
export function detectConditions(job: JobName, runsDesc: readonly JobRunRecord[], cfg: AlertConfig = DEFAULT_ALERT_CONFIG): AlertItem[] {
  const finished = runsDesc.filter((r) => r.status !== "running")
  const head = (n: number) => (finished.length >= n ? finished.slice(0, n) : null)
  const out: AlertItem[] = []

  const failures = head(cfg.consecutiveFailures)
  if (failures && failures.every((r) => r.status === "failed")) {
    const codes = [...new Set(failures.map((r) => r.errorCode ?? "unexpected"))]
    const db = codes.includes("db_error") ? " (incluye errores de base de datos)" : ""
    out.push({ key: `${job}:failures`, detail: `${JOB_LABEL[job]}: ${cfg.consecutiveFailures} ejecuciones consecutivas fallidas${db}. Códigos: ${codes.join(", ")}.` })
  }

  const incomplete = head(cfg.incompleteStreak)
  if (incomplete && incomplete.every((r) => r.status !== "success") && incomplete.some((r) => r.status === "incomplete")) {
    out.push({ key: `${job}:incomplete`, detail: `${JOB_LABEL[job]}: ${cfg.incompleteStreak} ejecuciones seguidas sin completar; hay trabajo pendiente acumulado.` })
  }

  const keyRuns = head(cfg.keyInvalidStreak)
  if (keyRuns && keyRuns.every((r) => r.errorCode === "riot_key_invalid")) {
    out.push({ key: "riot:key_invalid", detail: "Riot rechaza la clave de API (401/403): clave inválida o expirada. Renuévala en Vercel (RIOT_API_KEY)." })
  }
  return out
}

/** Claves que evalúa un trabajo (la de la clave de Riot es común a ambos). */
export function alertKeysFor(job: JobName): string[] {
  return [`${job}:failures`, `${job}:incomplete`, "riot:key_invalid"]
}

export function planAlerts(
  job: JobName,
  runsDesc: readonly JobRunRecord[],
  states: readonly AlertState[],
  nowMs: number,
  cfg: AlertConfig = DEFAULT_ALERT_CONFIG,
): AlertPlan {
  const nowIso = new Date(nowMs).toISOString()
  const active = new Map(detectConditions(job, runsDesc, cfg).map((c) => [c.key, c]))
  const byKey = new Map(states.map((s) => [s.key, s]))
  const latest = runsDesc.find((r) => r.status !== "running")
  const plan: AlertPlan = { updates: [], firing: [], recovered: [] }

  for (const key of alertKeysFor(job)) {
    const cond = active.get(key)
    const prev = byKey.get(key)
    if (cond) {
      if (!prev || prev.state === "resolved") {
        plan.updates.push({ key, state: "firing", firstDetectedAt: nowIso, lastSentAt: nowIso, resolvedAt: null, occurrences: 1, detail: cond.detail })
        plan.firing.push(cond)
      } else {
        const due = !prev.lastSentAt || nowMs - Date.parse(prev.lastSentAt) >= cfg.resendMs
        plan.updates.push({ ...prev, occurrences: prev.occurrences + 1, detail: cond.detail, lastSentAt: due ? nowIso : prev.lastSentAt })
        if (due) plan.firing.push({ key, detail: `${cond.detail} (sigue activa desde ${formatEventLongDateTime(new Date(prev.firstDetectedAt))})` })
      }
      continue
    }
    if (prev?.state !== "firing") continue
    // La clave de Riot solo se da por recuperada con una ejecución exitosa de este trabajo.
    if (key === "riot:key_invalid" && latest?.status !== "success") continue
    plan.updates.push({ ...prev, state: "resolved", resolvedAt: nowIso })
    if (prev.lastSentAt) plan.recovered.push({ key, detail: `Recuperada: ${prev.detail ?? key}` })
  }
  return plan
}

// ─────────────────────────────── Envío ───────────────────────────────

export type AlertEmailConfigResult = { enabled: true; config: ContactConfig } | { enabled: false; reason: "missing_config" }

/**
 * Reutiliza el proveedor del formulario de contacto (Resend, RESEND_API_KEY y CONTACT_FROM_EMAIL),
 * con destinatario propio ALERT_EMAIL_TO (puede ser el mismo correo de contacto). No depende de
 * CONTACT_ENABLED: desactivar el formulario no apaga las alertas.
 */
export function readAlertEmailConfig(env: Record<string, string | undefined> = process.env): AlertEmailConfigResult {
  const to = env.ALERT_EMAIL_TO?.trim() ?? ""
  const from = env.CONTACT_FROM_EMAIL?.trim() ?? ""
  const apiKey = env.RESEND_API_KEY?.trim() ?? ""
  const senderOk = /^([^<>\r\n"]{1,64})\s<([^<>\s]+)>$/.test(from) ? isValidEmail(/<([^<>\s]+)>$/.exec(from)![1]) : isValidEmail(from)
  if (!to || !isValidEmail(to) || !senderOk || !apiKey || /[\r\n]/.test(apiKey)) return { enabled: false, reason: "missing_config" }
  return { enabled: true, config: { to, from, apiKey } }
}

export function buildAlertEmail(plan: Pick<AlertPlan, "firing" | "recovered">, now: Date): { subject: string; text: string } {
  const parts: string[] = []
  if (plan.firing.length) parts.push(`${plan.firing.length} alerta(s)`)
  if (plan.recovered.length) parts.push(`${plan.recovered.length} recuperada(s)`)
  const lines = [
    `Estado operativo de SoloGae — ${formatEventLongDateTime(now)} (hora de Chile).`,
    "",
    ...(plan.firing.length ? ["Alertas activas:", ...plan.firing.map((f) => `- ${f.detail}`), ""] : []),
    ...(plan.recovered.length ? ["Recuperadas:", ...plan.recovered.map((r) => `- ${r.detail}`), ""] : []),
    "Detalle: GET /api/jobs/status (Authorization: Bearer <SCHEDULER_SECRET>) o docs/PROCEDIMIENTOS_ADMIN.md.",
  ]
  return { subject: headerSafe(`[SoloGae] Operación: ${parts.join(", ")}`), text: lines.join("\n") }
}

export type AlertDelivery = "none" | "sent" | "logged" | "provider_error"

/** Envía (o registra) el correo consolidado. Nunca lanza. */
export async function deliverAlerts(
  plan: Pick<AlertPlan, "firing" | "recovered">,
  now: Date,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<AlertDelivery> {
  if (plan.firing.length === 0 && plan.recovered.length === 0) return "none"
  const email = buildAlertEmail(plan, now)
  const cfg = readAlertEmailConfig(env)
  if (!cfg.enabled) {
    console.warn(`[alertas] ${email.subject} (correo no configurado: solo registro)`)
    for (const f of plan.firing) console.warn(`[alertas] ${f.key}: ${f.detail}`)
    for (const r of plan.recovered) console.warn(`[alertas] ${r.key}: recuperada`)
    return "logged"
  }
  try {
    const key = `alert-${now.toISOString()}-${[...plan.firing, ...plan.recovered].map((x) => x.key).join(",")}`
    const result = await sendWithResend(cfg.config, { subject: email.subject, text: email.text, replyTo: cfg.config.from }, key.slice(0, 250), fetchImpl)
    return result === "sent" ? "sent" : "provider_error"
  } catch {
    console.error("[alertas] No se pudo enviar el correo de alerta.")
    return "provider_error"
  }
}
