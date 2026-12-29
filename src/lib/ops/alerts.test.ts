import { afterEach, describe, expect, it, vi } from "vitest"
import { buildAlertEmail, deliverAlerts, detectConditions, planAlerts, readAlertEmailConfig } from "./alerts"
import type { AlertState } from "./repository"
import type { JobErrorCode, JobRunRecord, JobRunStatus } from "@/types/Ops"

let seq = 0
const run = (status: JobRunStatus, errorCode: JobErrorCode | null = null): JobRunRecord => ({
  runId: `r${seq++}`, job: "ingest", source: "scheduler", status, startedAt: "2027-01-20T15:00:00.000Z", finishedAt: null,
  leaseUntil: "2027-01-20T15:06:00.000Z", errorCode, summary: null,
})
const NOW = Date.parse("2027-01-20T15:00:00.000Z")
const HOUR = 3_600_000
const ENV_OK = { ALERT_EMAIL_TO: "org@example.com", CONTACT_FROM_EMAIL: "SoloGae <noreply@example.com>", RESEND_API_KEY: "re_test_value" }

afterEach(() => vi.restoreAllMocks())

describe("REQ-RF-C7-08 alertas", () => {
  it("un error aislado NO genera alerta; K fallos consecutivos sí", () => {
    expect(detectConditions("ingest", [run("failed", "unexpected")])).toEqual([])
    expect(detectConditions("ingest", [run("failed"), run("failed"), run("success")])).toEqual([])
    const items = detectConditions("ingest", [run("failed", "db_error"), run("failed", "unexpected"), run("failed", "db_error")])
    expect(items.map((i) => i.key)).toEqual(["ingest:failures"])
    expect(items[0].detail).toContain("base de datos")
  })

  it("trabajo pendiente acumulado (ejecuciones incompletas seguidas)", () => {
    const runs = [run("incomplete", "deadline"), run("incomplete", "partial"), run("failed"), run("incomplete", "deadline")]
    expect(detectConditions("ingest", runs).map((i) => i.key)).toEqual(["ingest:incomplete"])
    expect(detectConditions("ingest", runs.slice(0, 3))).toEqual([])
  })

  it("clave de Riot inválida: dos ejecuciones seguidas con riot_key_invalid", () => {
    expect(detectConditions("snapshot", [run("failed", "riot_key_invalid")])).toEqual([])
    expect(detectConditions("snapshot", [run("failed", "riot_key_invalid"), run("failed", "riot_key_invalid")]).map((i) => i.key)).toEqual(["riot:key_invalid"])
  })

  it("las ejecuciones en curso no cuentan", () => {
    expect(detectConditions("ingest", [run("running"), run("failed"), run("failed")])).toEqual([])
  })

  it("límite de frecuencia: no reenvía antes de 6 h; recordatorio después", () => {
    const runs = [run("failed"), run("failed"), run("failed")]
    const first = planAlerts("ingest", runs, [], NOW)
    expect(first.firing).toHaveLength(1)
    const states = first.updates
    expect(planAlerts("ingest", runs, states, NOW + HOUR).firing).toHaveLength(0)
    const later = planAlerts("ingest", runs, states, NOW + 6 * HOUR)
    expect(later.firing).toHaveLength(1)
    expect(later.firing[0].detail).toContain("sigue activa")
  })

  it("aviso de recuperación al volver a funcionar", () => {
    const states = planAlerts("ingest", [run("failed"), run("failed"), run("failed")], [], NOW).updates
    const plan = planAlerts("ingest", [run("success"), run("failed"), run("failed")], states, NOW + HOUR)
    expect(plan.recovered.map((r) => r.key)).toEqual(["ingest:failures"])
    expect(plan.updates[0]).toMatchObject({ state: "resolved" })
    // Ya resuelta: no se vuelve a avisar.
    expect(planAlerts("ingest", [run("success")], plan.updates, NOW + 2 * HOUR).recovered).toHaveLength(0)
  })

  it("la alerta de la clave de Riot solo se resuelve con una ejecución exitosa", () => {
    const keyRuns = [run("failed", "riot_key_invalid"), run("failed", "riot_key_invalid")]
    const states: AlertState[] = planAlerts("ingest", keyRuns, [], NOW).updates
    expect(planAlerts("ingest", [run("failed", "unexpected"), ...keyRuns], states, NOW).recovered).toHaveLength(0)
    expect(planAlerts("ingest", [run("success"), ...keyRuns], states, NOW).recovered.map((r) => r.key)).toEqual(["riot:key_invalid"])
  })

  it("consolidación: un solo correo con alertas y recuperaciones", () => {
    const email = buildAlertEmail({ firing: [{ key: "a", detail: "Falla A" }, { key: "b", detail: "Falla B" }], recovered: [{ key: "c", detail: "Recuperada: C" }] }, new Date(NOW))
    expect(email.subject).toBe("[SoloGae] Operación: 2 alerta(s), 1 recuperada(s)")
    expect(email.text).toContain("- Falla A")
    expect(email.text).toContain("Recuperada: C")
  })

  it("sin Resend/ALERT_EMAIL_TO: solo logs (nunca correo)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const fetchImpl = vi.fn()
    expect(await deliverAlerts({ firing: [{ key: "a", detail: "x" }], recovered: [] }, new Date(NOW), {}, fetchImpl as unknown as typeof fetch)).toBe("logged")
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
    expect(await deliverAlerts({ firing: [], recovered: [] }, new Date(NOW), ENV_OK, fetchImpl as unknown as typeof fetch)).toBe("none")
  })

  it("con Resend configurado envía un correo y no expone la clave", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: "1" }), { status: 200 }))
    expect(await deliverAlerts({ firing: [{ key: "a", detail: "x" }], recovered: [] }, new Date(NOW), ENV_OK, fetchImpl as unknown as typeof fetch)).toBe("sent")
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const body = String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body)
    expect(body).toContain("org@example.com")
    expect(body).not.toContain("re_test_value")
  })

  it("error del proveedor → provider_error sin lanzar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const fetchImpl = vi.fn(async () => new Response("", { status: 500 }))
    expect(await deliverAlerts({ firing: [{ key: "a", detail: "x" }], recovered: [] }, new Date(NOW), ENV_OK, fetchImpl as unknown as typeof fetch)).toBe("provider_error")
  })

  it("configuración del correo: valida destinatario, remitente y clave", () => {
    expect(readAlertEmailConfig(ENV_OK).enabled).toBe(true)
    expect(readAlertEmailConfig({ ...ENV_OK, ALERT_EMAIL_TO: "" }).enabled).toBe(false)
    expect(readAlertEmailConfig({ ...ENV_OK, ALERT_EMAIL_TO: "no-es-correo" }).enabled).toBe(false)
    expect(readAlertEmailConfig({ ...ENV_OK, CONTACT_FROM_EMAIL: "noreply@example.com" }).enabled).toBe(true)
    expect(readAlertEmailConfig({ ...ENV_OK, RESEND_API_KEY: "" }).enabled).toBe(false)
    // No depende de CONTACT_ENABLED.
    expect(readAlertEmailConfig({ ...ENV_OK, CONTACT_ENABLED: "false" }).enabled).toBe(true)
  })
})
