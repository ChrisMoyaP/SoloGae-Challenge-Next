"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { queryKeys } from "@/hooks/useSharedQueries"
import "./MockPanel.css"

/**
 * RF-86 — Panel flotante del modo simulación (solo `pnpm dev:mock`).
 * Los cambios se aplican en el servidor de simulación (memoria) sin reiniciar la aplicación;
 * los que afectan a datos recargan la página para que todas las vistas usen la nueva fecha.
 * Twitch se actualiza sin recargar (como en producción, vía React Query).
 */
interface PanelParticipant {
  id: string
  alias: string
  gameName: string
  tagLine: string
  region: string
  active: boolean
  competitionStatus: string
  prizeEligible: boolean
  paid: boolean
  twitch: string | null
  scenario: string
}

interface PanelData {
  state: {
    simNowMs: number
    frozen: boolean
    overlays: string[]
    apiErrors: boolean
    twitch: { mode: string; count: number; ended: string[] }
    pool: { mode: string; custom: number }
    contact: { mode: string }
    scenario: string
    confirmedPayments: number | null
    event: { start: string; end: string; days: number }
  }
  scenarios: { id: string; label: string; description: string }[]
  participants: PanelParticipant[]
  sanctions: { id: string; participantId: string; kind: string; reason: string }[]
  draws: { winnerGameName: string; winnerTagLine: string; verification: string; candidates: { gameName: string }[] }[]
  streams: string[]
}

const MINIMIZED_KEY = "sologae:mock:minimized"
const TZ = "America/Santiago"
const HOUR = 3_600_000
const DAY = 24 * HOUR

const STATUS_LABELS: Record<string, string> = {
  active: "Activo",
  withdrawn: "Retirado",
  suspended: "Suspendido",
  disqualified: "Descalificado",
}

function formatChile(ms: number) {
  return new Intl.DateTimeFormat("es-CL", { timeZone: TZ, dateStyle: "medium", timeStyle: "short" }).format(ms)
}

/** "AAAA-MM-DDTHH:mm" en hora de Chile, para el campo datetime-local. */
function toChileInput(ms: number) {
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(ms)
  return parts.replace(" ", "T")
}

/** Interpreta "AAAA-MM-DDTHH:mm" como hora de Chile (calcula el desfase real de esa fecha). */
function fromChileInput(value: string): number {
  const guess = Date.parse(`${value}:00Z`)
  const shown = Date.parse(`${toChileInput(guess)}:00Z`)
  return guess - (shown - guess)
}

function clearSnapshotCache() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i)
      if (key?.startsWith("sologae:query:")) sessionStorage.removeItem(key)
    }
  } catch {}
}

function eventPhase(now: number, start: number, end: number) {
  if (now < start) return "Próximamente"
  if (now >= end) return "Finalizado"
  return `En curso · día ${Math.floor((now - start) / DAY) + 1}`
}

export default function MockPanel() {
  const queryClient = useQueryClient()
  const [minimized, setMinimized] = useState(true)
  const [data, setData] = useState<PanelData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [dateInput, setDateInput] = useState("")
  const [dayInput, setDayInput] = useState(1)
  const [hourInput, setHourInput] = useState(21)
  const [selectedId, setSelectedId] = useState("")
  const [sanctionKind, setSanctionKind] = useState("warning")
  const [sanctionReason, setSanctionReason] = useState("")
  const [seed, setSeed] = useState("")
  const [customPool, setCustomPool] = useState(16)

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/mock/state", { cache: "no-store" })
      if (!res.ok) throw new Error(`Estado de simulación no disponible (${res.status})`)
      const json = (await res.json()) as PanelData
      setData(json)
      setDateInput(toChileInput(json.state.simNowMs))
      setCustomPool(json.state.pool.custom)
      setSelectedId((id) => id || json.participants[0]?.id || "")
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error")
    }
  }, [])

  useEffect(() => {
    try {
      setMinimized(localStorage.getItem(MINIMIZED_KEY) !== "0")
    } catch {}
    void load()
  }, [load])

  const toggle = () => {
    setMinimized((m) => {
      try {
        localStorage.setItem(MINIMIZED_KEY, m ? "0" : "1")
      } catch {}
      return !m
    })
  }

  /** Envía un cambio; `reload` recarga la página para que todas las vistas usen el nuevo estado. */
  const send = async (path: string, body: unknown, reload = true, message?: string) => {
    setBusy(true)
    setNotice(null)
    try {
      const res = await fetch(`/api/mock/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      })
      const json = (await res.json()) as PanelData & { error?: string }
      if (!res.ok) throw new Error(json.error ?? `Error ${res.status}`)
      if (reload) {
        clearSnapshotCache()
        window.location.reload()
        return
      }
      setData(json)
      if (message) setNotice(message)
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "No se pudo aplicar el cambio")
    } finally {
      setBusy(false)
    }
  }

  /** Twitch: sin recargar; React Query vuelve a consultar /api/twitch/live. */
  const twitch = async (twitchBody: Record<string, unknown>, message: string) => {
    await send("state", { twitch: twitchBody }, false, message)
    await queryClient.resetQueries({ queryKey: queryKeys.twitchLive })
  }

  /** RF-104: resultado simulado del formulario de contacto (nunca envía correos). */
  const contact = async (mode: string, message: string) => {
    await send("state", { contact: { mode } }, false, message)
    await queryClient.resetQueries({ queryKey: queryKeys.contactAvailability })
  }

  const endSelectedStream = async () => {
    const channel = document.querySelector<HTMLIFrameElement>("iframe[data-channel]")?.dataset.channel
    if (!channel) {
      setNotice("No hay un stream seleccionado en pantalla (ve a Inicio).")
      return
    }
    await twitch({ end: channel }, `Stream de ${channel} finalizado.`)
  }

  const s = data?.state
  const start = s ? Date.parse(s.event.start) : 0
  const end = s ? Date.parse(s.event.end) : 0
  const selected = useMemo(() => data?.participants.find((p) => p.id === selectedId) ?? null, [data, selectedId])

  return (
    <div className={`mockp${minimized ? " mockp--min" : ""}`} data-testid="mock-panel" aria-live="polite">
      <button type="button" className="mockp-badge" onClick={toggle} aria-expanded={!minimized} data-testid="mock-badge">
        <span className="mockp-dot" aria-hidden="true" />
        MODO SIMULACIÓN
        {s && <span className="mockp-badge-date">{formatChile(Date.now())}</span>}
        <span className="mockp-chevron" aria-hidden="true">{minimized ? "▴" : "▾"}</span>
      </button>

      {!minimized && (
        <div className="mockp-body" role="region" aria-label="Panel de simulación">
          {error && <p className="mockp-error">{error}</p>}
          {!s || !data ? (
            <p className="mockp-muted">Cargando simulación…</p>
          ) : (
            <>
              <p className="mockp-summary" data-testid="mock-summary">
                <strong>{eventPhase(Date.now(), start, end)}</strong> · {s.scenario}
                <br />
                Fecha simulada: <span data-testid="mock-date">{formatChile(Date.now())}</span>
                {s.frozen ? " (reloj detenido)" : " (avanza en tiempo real)"}
                {s.overlays.length > 0 && <><br />Datos: {s.overlays.join(", ")}</>}
                {s.apiErrors && <><br /><span className="mockp-warn">Errores de API activos</span></>}
              </p>
              {notice && <p className="mockp-notice" data-testid="mock-notice">{notice}</p>}

              <details open>
                <summary>Evento y fecha</summary>
                <div className="mockp-row">
                  <button type="button" disabled={busy} onClick={() => send("scenario", { id: "soon" })}>Próximamente</button>
                  <button type="button" disabled={busy} onClick={() => send("scenario", { id: "middle" })}>En curso</button>
                  <button type="button" disabled={busy} onClick={() => send("scenario", { id: "finished" })}>Finalizado</button>
                </div>
                <div className="mockp-row">
                  <label>
                    Día
                    <input type="number" min={1} max={s.event.days} value={dayInput} onChange={(e) => setDayInput(Number(e.target.value))} />
                  </label>
                  <label>
                    Hora
                    <input type="number" min={0} max={23} value={hourInput} onChange={(e) => setHourInput(Number(e.target.value))} />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => send("state", { simNow: start + (Math.max(1, Math.min(s.event.days, dayInput)) - 1) * DAY + Math.max(0, Math.min(23, hourInput)) * HOUR, frozen: s.frozen })}
                  >
                    Ir al día
                  </button>
                </div>
                <div className="mockp-row">
                  <label className="mockp-grow">
                    Fecha y hora (Chile)
                    <input type="datetime-local" value={dateInput} onChange={(e) => setDateInput(e.target.value)} data-testid="mock-datetime" />
                  </label>
                  <button type="button" disabled={busy || !dateInput} onClick={() => send("state", { simNow: fromChileInput(dateInput), frozen: s.frozen })}>
                    Aplicar
                  </button>
                </div>
                <label className="mockp-check">
                  <input type="checkbox" checked={s.frozen} disabled={busy} onChange={(e) => send("state", { frozen: e.target.checked })} />
                  Detener el reloj simulado
                </label>
              </details>

              <details open>
                <summary>Escenarios rápidos</summary>
                <div className="mockp-grid">
                  {data.scenarios.map((sc) => (
                    <button key={sc.id} type="button" disabled={busy} title={sc.description} onClick={() => send("scenario", { id: sc.id })} data-scenario={sc.id}>
                      {sc.label}
                    </button>
                  ))}
                </div>
              </details>

              <details>
                <summary>Twitch (sin recargar)</summary>
                <div className="mockp-row">
                  <span className="mockp-label">Streams:</span>
                  {[0, 1, 2, 3, data.streams.length].filter((n, i, arr) => arr.indexOf(n) === i).map((n) => (
                    <button key={n} type="button" disabled={busy} aria-pressed={s.twitch.count === n && s.twitch.mode === "live"} onClick={() => twitch({ count: n, mode: "live" }, `${n} stream(s) en directo.`)}>
                      {n}
                    </button>
                  ))}
                </div>
                <div className="mockp-row">
                  <button type="button" disabled={busy} aria-pressed={s.twitch.mode === "error"} onClick={() => twitch({ mode: "error" }, "Twitch responde con error.")}>Error de Twitch</button>
                  <button type="button" disabled={busy} aria-pressed={s.twitch.mode === "loading"} onClick={() => twitch({ mode: "loading" }, "Twitch tarda 8 s en responder.")}>Cargando</button>
                  <button type="button" disabled={busy} onClick={endSelectedStream}>Finalizar stream seleccionado</button>
                </div>
              </details>

              <details>
                <summary>Formulario de contacto</summary>
                <p className="mockp-muted">Nunca se envían correos: el resultado se simula.</p>
                <div className="mockp-row">
                  <button type="button" disabled={busy} aria-pressed={s.contact.mode === "success"} onClick={() => contact("success", "Contacto: envío exitoso.")}>Envío exitoso</button>
                  <button type="button" disabled={busy} aria-pressed={s.contact.mode === "provider_error"} onClick={() => contact("provider_error", "Contacto: error del proveedor.")}>Error del proveedor</button>
                  <button type="button" disabled={busy} aria-pressed={s.contact.mode === "disabled"} onClick={() => contact("disabled", "Contacto: servicio deshabilitado.")}>Deshabilitado</button>
                  <button type="button" disabled={busy} aria-pressed={s.contact.mode === "rate_limited"} onClick={() => contact("rate_limited", "Contacto: límite de solicitudes.")}>Límite de solicitudes</button>
                </div>
              </details>

              <details>
                <summary>Pozo de premios</summary>
                <p className="mockp-muted">Pagos confirmados efectivos: <strong>{s.confirmedPayments ?? "sin confirmar (estimado)"}</strong></p>
                <div className="mockp-row">
                  <button type="button" disabled={busy} aria-pressed={s.pool.mode === "records"} onClick={() => send("state", { pool: { mode: "records" } })}>Según pagos registrados</button>
                  <button type="button" disabled={busy} aria-pressed={s.pool.mode === "estimated"} onClick={() => send("state", { pool: { mode: "estimated" } })}>Pozo estimado</button>
                </div>
                <div className="mockp-row">
                  <label>
                    Pagos
                    <input type="number" min={0} max={500} value={customPool} onChange={(e) => setCustomPool(Number(e.target.value))} />
                  </label>
                  <button type="button" disabled={busy} onClick={() => send("state", { pool: { mode: "custom", custom: customPool } })}>Fijar pagos confirmados</button>
                  <button type="button" disabled={busy} onClick={() => send("state", { pool: { mode: "custom", custom: 2 } })}>Participantes insuficientes</button>
                </div>
              </details>

              <details>
                <summary>Administración simulada</summary>
                <label className="mockp-grow">
                  Participante
                  <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} data-testid="mock-participant">
                    {data.participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.alias} ({p.gameName}#{p.tagLine}){p.active ? "" : " · inactivo"}
                      </option>
                    ))}
                  </select>
                </label>
                {selected && (
                  <>
                    <p className="mockp-muted">{selected.scenario}</p>
                    <div className="mockp-row">
                      <label className="mockp-check">
                        <input type="checkbox" checked={selected.active} disabled={busy} onChange={(e) => send("admin", { action: "active", participantId: selected.id, value: e.target.checked })} />
                        Activo
                      </label>
                      <label className="mockp-check">
                        <input type="checkbox" checked={selected.prizeEligible} disabled={busy} onChange={(e) => send("admin", { action: "prizeEligible", participantId: selected.id, value: e.target.checked })} />
                        Opta a premios
                      </label>
                      <label className="mockp-check">
                        <input type="checkbox" checked={selected.paid} disabled={busy} onChange={(e) => send("admin", { action: "payment", participantId: selected.id, value: e.target.checked })} />
                        Pago confirmado
                      </label>
                    </div>
                    <div className="mockp-row">
                      <label>
                        Estado
                        <select value={selected.competitionStatus} disabled={busy} onChange={(e) => send("admin", { action: "status", participantId: selected.id, value: e.target.value })}>
                          {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="mockp-row">
                      <label>
                        Sanción
                        <select value={sanctionKind} onChange={(e) => setSanctionKind(e.target.value)}>
                          <option value="warning">Advertencia</option>
                          <option value="suspension">Suspensión</option>
                          <option value="prize_forfeit">Pérdida de premio</option>
                          <option value="disqualification">Descalificación</option>
                        </select>
                      </label>
                      <input className="mockp-grow" placeholder="Motivo" value={sanctionReason} maxLength={300} onChange={(e) => setSanctionReason(e.target.value)} />
                      <button type="button" disabled={busy} onClick={() => send("admin", { action: "sanction", participantId: selected.id, kind: sanctionKind, reason: sanctionReason }, false, "Sanción registrada (solo en memoria).")}>
                        Registrar
                      </button>
                    </div>
                    {data.sanctions.filter((x) => x.participantId === selected.id).length > 0 && (
                      <ul className="mockp-list">
                        {data.sanctions.filter((x) => x.participantId === selected.id).map((x) => <li key={x.id}>{x.kind}: {x.reason}</li>)}
                      </ul>
                    )}
                  </>
                )}
                <div className="mockp-row">
                  <input className="mockp-grow" placeholder="Semilla pública del sorteo (opcional)" value={seed} onChange={(e) => setSeed(e.target.value)} />
                  <button type="button" disabled={busy} onClick={() => send("admin", { action: "draw", seed })}>Sortear El Constante</button>
                </div>
                {data.draws.map((d) => (
                  <p key={d.verification} className="mockp-muted">
                    Sorteo registrado: ganó {d.winnerGameName}#{d.winnerTagLine} entre {d.candidates.length} (hash {d.verification.slice(0, 12)}…)
                  </p>
                ))}
                <p className="mockp-muted">Importador CSV: en /admin/importar-participantes usa la clave <code>simulacion-local-clave-de-prueba-inerte</code>; los Riot ID con etiqueta SIM existen.</p>
              </details>

              <div className="mockp-footer">
                <button type="button" className="mockp-reset" disabled={busy} onClick={() => send("reset", {})} data-testid="mock-reset">
                  Restablecer simulación
                </button>
                <button type="button" onClick={toggle}>Minimizar</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
