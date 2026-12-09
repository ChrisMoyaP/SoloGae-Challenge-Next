"use client"

import Link from "next/link"
import { useId, useRef, useState, type FormEvent } from "react"
import { postJson } from "@/lib/clientApi"
import {
  CONTACT_HONEYPOT_FIELD,
  CONTACT_MESSAGE_MAX,
  CONTACT_REASONS,
  isContactReason,
  messageLength,
  validateContactInput,
  type ContactApiResponse,
  type ContactField,
} from "@/lib/contact/shared"
import { LEGAL_ROUTES } from "@/constants/site"
import { useContactAvailabilityQuery } from "@/hooks/useSharedQueries"
import "./styles.css"

/**
 * RF-104 — Formulario de contacto.
 * Estados: disponible · campos inválidos · enviando · enviado · error · no disponible · límite alcanzado
 * (y duplicado). Solo muestra "enviado" si el servidor confirmó que el proveedor aceptó el correo.
 */

export type ContactFormStatus =
  | "idle"
  | "sending"
  | "sent"
  | "error"
  | "unavailable"
  | "rate_limited"
  | "duplicate"

export const CONTACT_UNAVAILABLE_TEXT = "El formulario de contacto estará disponible próximamente."

const STATUS_TEXT: Partial<Record<ContactFormStatus, string>> = {
  error: "No pudimos enviar tu consulta. Inténtalo de nuevo en unos minutos.",
  rate_limited: "Has enviado demasiadas consultas seguidas. Espera unos minutos antes de intentarlo de nuevo.",
  duplicate: "Ya recibimos esta misma consulta. No es necesario enviarla otra vez.",
}

type Errors = Partial<Record<ContactField, string>>

const FIELD_ORDER: ContactField[] = ["email", "reason", "message", "privacy"]

export default function ContactForm({ initialReason }: { initialReason?: string }) {
  const ids = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const availability = useContactAvailabilityQuery()

  const [email, setEmail] = useState("")
  const [reason, setReason] = useState(isContactReason(initialReason) ? initialReason : "")
  const [message, setMessage] = useState("")
  const [privacy, setPrivacy] = useState(false)
  const [honeypot, setHoneypot] = useState("")
  const [errors, setErrors] = useState<Errors>({})
  const [status, setStatus] = useState<ContactFormStatus>("idle")

  const checking = availability.isLoading
  const unavailable = status === "unavailable" || availability.isError || availability.data?.enabled === false
  const sending = status === "sending"
  const locked = checking || unavailable || sending
  const count = messageLength(message)

  const fieldId = (f: string) => `${ids}-${f}`
  const errorId = (f: ContactField) => `${ids}-${f}-error`
  const describedBy = (f: ContactField, extra?: string) =>
    [errors[f] ? errorId(f) : null, extra].filter(Boolean).join(" ") || undefined

  const clearError = (f: ContactField) => {
    if (errors[f]) setErrors((prev) => ({ ...prev, [f]: undefined }))
    if (status !== "idle" && status !== "sending") setStatus("idle")
  }

  const focusFirstError = (errs: Errors) => {
    const first = FIELD_ORDER.find((f) => errs[f])
    if (first) formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus()
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (locked) return

    const validation = validateContactInput({ email, reason, message, privacyAccepted: privacy })
    if (!validation.ok) {
      setErrors(validation.errors)
      setStatus("idle")
      focusFirstError(validation.errors)
      return
    }

    setErrors({})
    setStatus("sending")
    try {
      const { status: http, body } = await postJson<ContactApiResponse>("/api/contact", {
        ...validation.data,
        privacyAccepted: true,
        [CONTACT_HONEYPOT_FIELD]: honeypot,
      })
      if (http === 200 && body?.status === "sent") {
        setStatus("sent")
        return
      }
      if (body?.status === "invalid" && body.errors && Object.keys(body.errors).length > 0) {
        setErrors(body.errors)
        setStatus("idle")
        focusFirstError(body.errors)
        return
      }
      if (http === 503 || body?.status === "unavailable") return setStatus("unavailable")
      if (http === 429 || body?.status === "rate_limited") return setStatus("rate_limited")
      if (http === 409 || body?.status === "duplicate") return setStatus("duplicate")
      setStatus("error")
    } catch {
      setStatus("error")
    }
  }

  function resetForm() {
    setEmail("")
    setReason("")
    setMessage("")
    setPrivacy(false)
    setErrors({})
    setStatus("idle")
  }

  if (status === "sent") {
    return (
      <div className="sg-card ctc-card ctc-done" role="status" data-testid="contact-success">
        <h2 className="ctc-done-title">Consulta enviada</h2>
        <p>Recibimos tu consulta. Te responderemos al correo que indicaste.</p>
        <button type="button" className="sg-btn sg-btn-secondary" onClick={resetForm}>
          Enviar otra consulta
        </button>
      </div>
    )
  }

  const statusText = STATUS_TEXT[status]

  return (
    <form
      ref={formRef}
      className="sg-card ctc-card"
      noValidate
      onSubmit={onSubmit}
      aria-busy={sending || checking}
      data-testid="contact-form"
      data-state={checking ? "checking" : unavailable ? "unavailable" : status}
    >
      {unavailable && (
        <p className="ctc-banner ctc-banner-info" role="status" data-testid="contact-unavailable">
          {CONTACT_UNAVAILABLE_TEXT}
        </p>
      )}
      {!unavailable && statusText && (
        <p className="ctc-banner ctc-banner-error" role="alert" data-testid="contact-status">
          {statusText}
        </p>
      )}

      <fieldset className="ctc-fields" disabled={locked}>
        <div className="ctc-field">
          <label htmlFor={fieldId("email")}>Correo electrónico</label>
          <input
            id={fieldId("email")}
            data-field="email"
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(e) => { setEmail(e.target.value); clearError("email") }}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={describedBy("email")}
          />
          {errors.email && <p id={errorId("email")} className="ctc-error">{errors.email}</p>}
        </div>

        <div className="ctc-field">
          <label htmlFor={fieldId("reason")}>Motivo de la consulta</label>
          <select
            id={fieldId("reason")}
            data-field="reason"
            name="reason"
            required
            value={reason}
            onChange={(e) => { setReason(e.target.value); clearError("reason") }}
            aria-invalid={errors.reason ? true : undefined}
            aria-describedby={describedBy("reason")}
          >
            <option value="" disabled>Selecciona un motivo</option>
            {CONTACT_REASONS.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
          {errors.reason && <p id={errorId("reason")} className="ctc-error">{errors.reason}</p>}
        </div>

        <div className="ctc-field">
          <label htmlFor={fieldId("message")}>Mensaje</label>
          <textarea
            id={fieldId("message")}
            data-field="message"
            name="message"
            rows={7}
            required
            maxLength={CONTACT_MESSAGE_MAX + 200}
            value={message}
            onChange={(e) => { setMessage(e.target.value); clearError("message") }}
            aria-invalid={errors.message ? true : undefined}
            aria-describedby={describedBy("message", `${ids}-counter`)}
          />
          <div className="ctc-field-foot">
            {errors.message ? <p id={errorId("message")} className="ctc-error">{errors.message}</p> : <span />}
            <span
              id={`${ids}-counter`}
              className={`ctc-counter${count > CONTACT_MESSAGE_MAX ? " is-over" : ""}`}
              data-testid="contact-counter"
            >
              {count.toLocaleString("es-CL")} / {CONTACT_MESSAGE_MAX.toLocaleString("es-CL")}
            </span>
          </div>
        </div>

        {/* Honeypot: oculto para personas y lectores de pantalla. */}
        <div className="ctc-hp" aria-hidden="true">
          <label htmlFor={fieldId("hp")}>No completar este campo</label>
          <input
            id={fieldId("hp")}
            type="text"
            name={CONTACT_HONEYPOT_FIELD}
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        <div className="ctc-field">
          <div className="ctc-check">
            <input
              id={fieldId("privacy")}
              data-field="privacy"
              type="checkbox"
              name="privacy"
              checked={privacy}
              onChange={(e) => { setPrivacy(e.target.checked); clearError("privacy") }}
              aria-invalid={errors.privacy ? true : undefined}
              aria-describedby={describedBy("privacy")}
            />
            <label htmlFor={fieldId("privacy")}>
              He leído la <Link href={LEGAL_ROUTES.privacy}>política de privacidad</Link>
            </label>
          </div>
          {errors.privacy && <p id={errorId("privacy")} className="ctc-error">{errors.privacy}</p>}
        </div>

        <div className="ctc-actions">
          <button type="submit" className="sg-btn sg-btn-primary ctc-submit">
            {sending ? "Enviando…" : "Enviar consulta"}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
