// RF-64 — Conexión a la rama Neon `testing` SOLO después de verificar el destino.
//
// 1. Comparación local (sin conectarse a producción): el endpoint de E2E_DATABASE_URL
//    (normalizado pooled/direct) debe ser distinto del de DATABASE_URL en .env.local.
// 2. Confirmación en el servidor: `neon.endpoint_id` informado por el compute debe ser el
//    endpoint esperado (el pooler no redirige a otro compute) y no el de producción.
//
// Nunca registra la cadena de conexión. Ante cualquier duda lanza un error (falla cerrado).
// Usado por los scripts de scripts/testing-db y por las pruebas tests/db/*.db.test.ts.
import path from "node:path"
import { neon } from "@neondatabase/serverless"
import { checkIsolatedTarget, parseNeonTarget, readLocalDatabaseUrl, redactEndpoint } from "../../tests/db/neonTarget.ts"

export const PROJECT_ROOT = path.resolve(import.meta.dirname, "..", "..")

export class TestingDbNotVerifiedError extends Error {}

let cached = null

/** @returns {Promise<{ sql: import("@neondatabase/serverless").NeonQueryFunction<false, false>, endpoint: string, branch: string, reasons: string[] }>} */
export function connectVerifiedTestingDb() {
  cached ??= verify()
  return cached
}

async function verify() {
  const testUrl = process.env.E2E_DATABASE_URL
  const prodUrl = readLocalDatabaseUrl(PROJECT_ROOT)
  const check = checkIsolatedTarget(testUrl, prodUrl)
  if (!check.ok || !testUrl) throw new TestingDbNotVerifiedError(`Destino no verificado: ${check.reasons.join("; ")}`)
  const expected = parseNeonTarget(testUrl)?.endpointId
  const production = prodUrl ? parseNeonTarget(prodUrl)?.endpointId : null

  const sql = neon(testUrl)
  const [ids] = await sql`
    SELECT current_setting('neon.endpoint_id', true) AS endpoint, current_setting('neon.branch_id', true) AS branch`
  const reported = ids?.endpoint ? String(ids.endpoint).toLowerCase() : null
  if (!reported || reported !== expected || reported === production) {
    throw new TestingDbNotVerifiedError("El compute no confirma el endpoint de testing (neon.endpoint_id).")
  }
  return {
    sql,
    endpoint: redactEndpoint(reported),
    branch: ids.branch ? `br-…-${String(ids.branch).slice(-4)}` : "(desconocida)",
    reasons: check.reasons,
  }
}

/** Divide un archivo SQL en sentencias (respeta bloques $$ … $$ y omite comentarios de línea). */
export function splitSqlStatements(text) {
  const statements = []
  let current = ""
  let inDollar = false
  for (const rawLine of text.split(/\r?\n/)) {
    const line = inDollar ? rawLine : rawLine.replace(/^\s*--.*$/, "")
    const dollarCount = (line.match(/\$\$/g) ?? []).length
    if (dollarCount % 2 === 1) inDollar = !inDollar
    current += line + "\n"
    if (!inDollar && /;\s*$/.test(line)) {
      const stmt = current.trim().replace(/;\s*$/, "")
      if (stmt) statements.push(stmt)
      current = ""
    }
  }
  if (current.trim()) statements.push(current.trim())
  return statements
}
