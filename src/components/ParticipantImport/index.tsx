"use client"

import { PLATFORM_LABEL } from "@/lib/streams/streamUrl"
import { useState, type ChangeEvent } from "react"
import { PLATFORMS } from "@/constants/regions"
import { IMPORT_TEMPLATE_CSV, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, MAX_RIOT_VERIFY_ROWS, utf8ByteLength } from "@/lib/participantImport"
import type {
  ImportCommitResponse,
  ImportPreviewResponse,
  ImportRequestBody,
  ImportRowStatus,
} from "@/types/ParticipantImport"
import "./styles.css"

const ENDPOINT = "/api/admin/participants/import"

const STATUS_LABEL: Record<ImportRowStatus, { text: string; className: string }> = {
  valid: { text: "Válida", className: "sg-badge-teal" },
  duplicate_in_file: { text: "Duplicada en archivo", className: "sg-badge-tournament" },
  already_exists: { text: "Ya registrada", className: "sg-badge-challenge" },
  invalid: { text: "Inválida", className: "sg-badge-live" },
}

type ApiResult<T> = { ok: true; data: T } | { ok: false; message: string }

/**
 * Llamada POST de administración. No usa fetchApi (solo GET, pensado para React Query):
 * es una mutación puntual con cabecera Authorization que no debe reintentarse ni cachearse.
 */
async function postImport<T>(secret: string, body: ImportRequestBody): Promise<ApiResult<T>> {
  let res: Response
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify(body),
      cache: "no-store",
    })
  } catch {
    return { ok: false, message: "No se pudo conectar con el servidor." }
  }
  if (res.status === 401) return { ok: false, message: "Clave de importación incorrecta o importación no habilitada en el servidor." }
  if (res.status === 429) return { ok: false, message: "Demasiadas solicitudes. Espera un minuto y vuelve a intentarlo." }
  let payload: unknown = null
  try {
    payload = await res.json()
  } catch {
    payload = null
  }
  if (!res.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `La solicitud falló (${res.status}).`
    return { ok: false, message }
  }
  return { ok: true, data: payload as T }
}

function downloadTemplate() {
  const blob = new Blob(["﻿", IMPORT_TEMPLATE_CSV], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = "plantilla-participantes.csv"
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export default function ParticipantImport() {
  const [secret, setSecret] = useState("")
  const [csv, setCsv] = useState("")
  const [fileName, setFileName] = useState<string | null>(null)
  const [verifyRiot, setVerifyRiot] = useState(false)
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [result, setResult] = useState<ImportCommitResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null)

  // Cualquier cambio de datos invalida la vista previa: la confirmación debe coincidir con ella.
  function resetPreview() {
    setPreview(null)
    setConfirmed(false)
    setResult(null)
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    resetPreview()
    setError(null)
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`El archivo supera el tamaño máximo de ${Math.round(MAX_IMPORT_BYTES / 1024)} KB.`)
      return
    }
    setFileName(file.name)
    setCsv(await file.text())
  }

  async function handlePreview() {
    setError(null)
    setResult(null)
    setConfirmed(false)
    if (!secret) return setError("Ingresa la clave de importación.")
    if (!csv.trim()) return setError("Selecciona un archivo CSV o pega su contenido.")
    if (utf8ByteLength(csv) > MAX_IMPORT_BYTES) {
      return setError(`El contenido supera el tamaño máximo de ${Math.round(MAX_IMPORT_BYTES / 1024)} KB.`)
    }
    setBusy("preview")
    const res = await postImport<ImportPreviewResponse>(secret, { csv, mode: "preview", verifyRiot })
    setBusy(null)
    if (res.ok) setPreview(res.data)
    else {
      setPreview(null)
      setError(res.message)
    }
  }

  async function handleCommit() {
    if (!preview || !confirmed) return
    setError(null)
    setBusy("commit")
    const res = await postImport<ImportCommitResponse>(secret, {
      csv,
      mode: "commit",
      verifyRiot: preview.verifiedRiot,
      confirm: true,
      importId: preview.importId,
    })
    setBusy(null)
    if (res.ok) {
      setResult(res.data)
      setPreview(null)
      setConfirmed(false)
      // RF-62: la clave solo vive en memoria y se descarta al terminar la importación.
      setSecret("")
    } else setError(res.message)
  }

  const validCount = preview?.summary.valid ?? 0

  return (
    <main className="sg-container pimp">
      <header className="pimp-header">
        <h1 className="pimp-title">Importar participantes</h1>
        <p className="pimp-desc">
          Carga masiva desde CSV. Primero se muestra una vista previa; nada se guarda hasta confirmar.
          Máximo {MAX_IMPORT_ROWS} filas y {Math.round(MAX_IMPORT_BYTES / 1024)} KB por archivo.
        </p>
      </header>

      <section className="sg-card pimp-form" aria-label="Datos de la importación">
        <label className="pimp-field">
          <span>Clave de importación</span>
          <input
            type="password"
            autoComplete="off"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder="Clave exclusiva de importación"
            aria-describedby="pimp-secret-hint"
          />
        </label>
        <p id="pimp-secret-hint" className="pimp-hint">
          Se envía solo en la solicitud al servidor; no se guarda en el navegador. Sin una clave de importación
          configurada en el servidor, la importación web está deshabilitada.
        </p>

        <div className="pimp-row">
          <label className="pimp-field">
            <span>Archivo CSV (UTF-8)</span>
            <input type="file" accept=".csv,text/csv" onChange={handleFile} />
          </label>
          <div className="pimp-template">
            <button type="button" className="sg-btn sg-btn-secondary sg-btn-sm" onClick={downloadTemplate}>
              Descargar plantilla
            </button>
            <a className="sg-btn-ghost" href="/plantillas/participantes.csv" download>
              Ver plantilla
            </a>
          </div>
        </div>
        {fileName && <p className="pimp-hint">Archivo cargado: {fileName}</p>}

        <label className="pimp-field">
          <span>O pega el contenido del CSV</span>
          <textarea
            rows={6}
            value={csv}
            spellCheck={false}
            onChange={(e) => {
              setCsv(e.target.value)
              setFileName(null)
              resetPreview()
            }}
            placeholder="riot_id,alias,region,stream,cuenta_principal,estado"
          />
        </label>

        <label className="pimp-check">
          <input
            type="checkbox"
            checked={verifyRiot}
            onChange={(e) => {
              setVerifyRiot(e.target.checked)
              resetPreview()
            }}
          />
          <span>Verificar cuentas en Riot (máximo {MAX_RIOT_VERIFY_ROWS} filas válidas)</span>
        </label>

        <div className="pimp-actions">
          <button type="button" className="sg-btn sg-btn-primary" onClick={handlePreview} disabled={busy !== null}>
            {busy === "preview" ? "Procesando…" : "Previsualizar"}
          </button>
        </div>
      </section>

      {error && (
        <p className="pimp-error" role="alert">
          {error}
        </p>
      )}

      {preview && (
        <section className="sg-card pimp-preview" aria-label="Vista previa">
          <h2 className="sg-section-title">Vista previa</h2>
          <dl className="pimp-summary">
            <div><dt>Total</dt><dd>{preview.summary.total}</dd></div>
            <div><dt>Válidas</dt><dd>{preview.summary.valid}</dd></div>
            <div><dt>Duplicadas</dt><dd>{preview.summary.duplicates}</dd></div>
            <div><dt>Ya registradas</dt><dd>{preview.summary.existing}</dd></div>
            <div><dt>Inválidas</dt><dd>{preview.summary.invalid}</dd></div>
          </dl>

          {preview.warnings.length > 0 && (
            <ul className="pimp-warnings">
              {preview.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}

          <div className="pimp-table-wrap">
            <table className="pimp-table">
              <thead>
                <tr>
                  <th>Línea</th>
                  <th>Estado</th>
                  <th>Riot ID</th>
                  <th>Alias</th>
                  <th>Región</th>
                  <th>Stream</th>
                  <th>Cuenta principal</th>
                  <th>Activo</th>
                  <th>Observaciones</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.line} className={`pimp-row-${row.status}`}>
                    <td>{row.line}</td>
                    <td>
                      <span className={`sg-badge ${STATUS_LABEL[row.status].className}`}>
                        {STATUS_LABEL[row.status].text}
                      </span>
                    </td>
                    <td>{row.riotId || "—"}</td>
                    <td>{row.alias || "—"}</td>
                    <td>{row.region ? PLATFORMS[row.region].label : row.regionInput || "—"}</td>
                    <td>{row.streamUrl ? <span title={row.streamUrl}>{row.streamPlatform ? `${PLATFORM_LABEL[row.streamPlatform]} · ` : ""}{row.streamUrl.replace(/^https:\/\/(www\.)?/, "")}</span> : "—"}</td>
                    <td>{row.cuentaPrincipal ?? "—"}</td>
                    <td>{row.active ? "Sí" : "No"}</td>
                    <td>
                      {row.errors.length > 0 ? (
                        <ul className="pimp-errors">
                          {row.errors.map((e, i) => (
                            <li key={`${e.field}-${i}`}>{e.message}</li>
                          ))}
                        </ul>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pimp-confirm">
            <label className="pimp-check">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={validCount === 0}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>Revisé la vista previa y quiero importar las {validCount} filas válidas.</span>
            </label>
            <button
              type="button"
              className="sg-btn sg-btn-purple"
              onClick={handleCommit}
              disabled={!confirmed || validCount === 0 || busy !== null}
            >
              {busy === "commit" ? "Importando…" : `Confirmar importación (${validCount})`}
            </button>
          </div>
        </section>
      )}

      {result && (
        <section className="sg-card pimp-result" aria-label="Resultado de la importación" role="status">
          <h2 className="sg-section-title">Importación finalizada</h2>
          <dl className="pimp-summary">
            <div><dt>Importadas</dt><dd>{result.imported}</dd></div>
            <div><dt>Omitidas (ya existían)</dt><dd>{result.skipped}</dd></div>
            <div><dt>Rechazadas</dt><dd>{result.rejected}</dd></div>
            <div><dt>Con error</dt><dd>{result.errors.length}</dd></div>
          </dl>
          {result.errors.length > 0 && (
            <ul className="pimp-errors">
              {result.errors.map((e) => (
                <li key={e.line}>
                  Línea {e.line} ({e.riotId}): {e.message}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  )
}
