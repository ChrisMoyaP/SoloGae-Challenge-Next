// RF-C7-09 — Utilidades comunes de los procedimientos administrativos (scripts/admin/*.mjs).
//
// Reglas (docs/PROCEDIMIENTOS_ADMIN.md):
//  - Verificación de destino: local (localhost), preview (Vercel Preview declarado) o producción.
//    Producción se RECHAZA salvo el flag explícito --production.
//  - Toda escritura exige --confirm y --actor (quién la ejecuta). Sin --confirm: simulación.
//  - Los secretos se leen de variables de entorno del sistema; nunca se imprimen ni se registran.
//  - Cada ejecución deja un registro (JSON por línea) en .admin-logs/ (ignorado por git) sin secretos.
import { appendFileSync, mkdirSync } from "node:fs"
import path from "node:path"

export const PROJECT_ROOT = path.resolve(import.meta.dirname, "..", "..")

export class AdminScriptError extends Error {
  constructor(message, exitCode = 2) {
    super(message)
    this.exitCode = exitCode
  }
}

/** Argumentos --flag valor / --flag (booleano). El primer argumento sin guiones es la acción. */
export function parseArgs(argv) {
  const flags = {}
  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith("--")) {
      positional.push(a)
      continue
    }
    const key = a.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith("--")) {
      flags[key] = next
      i++
    } else {
      flags[key] = true
    }
  }
  return { action: positional[0] ?? null, positional, flags }
}

/**
 * Clasifica el destino HTTP. Preview solo si el host está declarado en SOLOGAE_PREVIEW_HOSTS
 * (lista separada por comas) o es un despliegue de rama de Vercel (*-git-*.vercel.app).
 * Cualquier otro host se trata como PRODUCCIÓN (criterio conservador).
 */
/** @param {string} rawUrl @param {Record<string, string | undefined>} [env] */
export function classifyTarget(rawUrl, env = process.env) {
  let url
  try {
    url = new URL(rawUrl)
  } catch {
    throw new AdminScriptError("Destino inválido: usa --target https://<host> (o SOLOGAE_BASE_URL).")
  }
  const host = url.hostname.toLowerCase()
  if (host === "localhost" || host === "127.0.0.1") return { kind: "local", origin: url.origin }
  if (url.protocol !== "https:") throw new AdminScriptError("Solo se aceptan destinos https (o localhost).")
  const previews = (env.SOLOGAE_PREVIEW_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)
  if (previews.includes(host) || /-git-[a-z0-9-]+\.vercel\.app$/.test(host)) return { kind: "preview", origin: url.origin }
  return { kind: "production", origin: url.origin }
}

/** Resuelve y verifica el destino. Producción exige --production. */
/** @param {Record<string, string | boolean>} flags @param {Record<string, string | undefined>} [env] */
export function resolveTarget(flags, env = process.env) {
  const raw = typeof flags.target === "string" ? flags.target : env.SOLOGAE_BASE_URL
  if (!raw) throw new AdminScriptError("Falta el destino: --target <url> o SOLOGAE_BASE_URL.")
  const target = classifyTarget(raw, env)
  if (target.kind === "production" && flags.production !== true) {
    throw new AdminScriptError(`El destino ${target.origin} se considera PRODUCCIÓN: se rechaza. Agrega --production solo con autorización.`)
  }
  return target
}

/** Escritura: exige --confirm y --actor (>= 2 caracteres). Devuelve el actor o null (simulación). */
/** @param {Record<string, string | boolean | undefined>} flags */
export function requireWrite(flags) {
  const actor = typeof flags.actor === "string" ? flags.actor.trim() : ""
  if (flags.confirm !== true) return { confirmed: false, actor: actor || null }
  if (actor.length < 2) throw new AdminScriptError("Las escrituras requieren --actor \"<nombre>\" (quién ejecuta el procedimiento).")
  return { confirmed: true, actor: actor.slice(0, 80) }
}

/** @param {string[]} names @param {Record<string, string | undefined>} [env] */
export function readSecret(names, env = process.env) {
  for (const name of names) {
    const v = env[name]
    if (v && v.length >= 16) return { name, value: v }
  }
  throw new AdminScriptError(`Falta el secreto (${names.join(" o ")}) en las variables de entorno del sistema.`)
}

/** Llama a un endpoint protegido. Nunca registra el secreto ni la respuesta completa de errores. */
/**
 * @param {{ kind: string, origin: string }} target
 * @param {string} apiPath
 * @param {{ method?: string, body?: unknown, secret: { name: string, value: string }, fetchImpl?: typeof fetch, timeoutMs?: number }} opts
 */
export async function callApi(target, apiPath, { method = "GET", body, secret, fetchImpl = fetch, timeoutMs = 320_000 }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchImpl(`${target.origin}${apiPath}`, {
      method,
      headers: { Authorization: `Bearer ${secret.value}`, "Content-Type": "application/json", "X-SoloGae-Source": "manual" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
    const data = await res.json().catch(() => null)
    return { status: res.status, ok: res.ok, data }
  } finally {
    clearTimeout(timer)
  }
}

/** Registro local de la ejecución (sin secretos). */
/** @param {Record<string, unknown>} entry @param {{ dir?: string, now?: Date }} [opts] */
export function logResult(entry, { dir = path.join(PROJECT_ROOT, ".admin-logs"), now = new Date() } = {}) {
  const line = JSON.stringify({ at: now.toISOString(), ...entry })
  if (/Bearer\s|postgres(ql)?:\/\//i.test(line)) throw new AdminScriptError("El registro contendría datos sensibles: no se escribe.")
  mkdirSync(dir, { recursive: true })
  appendFileSync(path.join(dir, `${now.toISOString().slice(0, 7)}.jsonl`), line + "\n", "utf8")
  return line
}

/** Ejecuta el procedimiento con manejo uniforme de errores y código de salida. */
export async function main(fn) {
  try {
    const code = await fn()
    process.exitCode = typeof code === "number" ? code : 0
  } catch (err) {
    console.error(`[admin] ${err instanceof Error ? err.message : "error desconocido"}`)
    process.exitCode = err instanceof AdminScriptError ? err.exitCode : 1
  }
}

export function printJson(label, data) {
  console.log(`[admin] ${label}:`)
  console.log(JSON.stringify(data, null, 2))
}

/**
 * Conexión a la base para los procedimientos que escriben directamente (sanciones, sorteos):
 *  - por defecto, SOLO la rama Neon aislada verificada (E2E_DATABASE_URL, scripts/testing-db);
 *  - producción únicamente con --production y la variable explícita ADMIN_DATABASE_URL.
 * Nunca imprime la cadena de conexión.
 */
/** @param {Record<string, string | boolean | undefined>} flags @param {Record<string, string | undefined>} [env] */
export async function connectAdminDb(flags, env = process.env) {
  if (flags.production === true) {
    const url = env.ADMIN_DATABASE_URL
    if (!url) throw new AdminScriptError("--production requiere ADMIN_DATABASE_URL (variable explícita del sistema).")
    const { neon } = await import("@neondatabase/serverless")
    return { sql: neon(url), kind: "production", label: "producción (ADMIN_DATABASE_URL)" }
  }
  const { connectVerifiedTestingDb } = await import("../testing-db/connection.mjs")
  try {
    const { sql, endpoint, branch } = await connectVerifiedTestingDb()
    return { sql, kind: "testing", label: `rama aislada ${endpoint} (${branch})` }
  } catch (err) {
    throw new AdminScriptError(`Base de pruebas no verificada: ${err instanceof Error ? err.message : "error"}. Nada se escribió.`)
  }
}
