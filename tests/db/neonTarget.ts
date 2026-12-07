import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

/**
 * RF-64 — Identificación del destino de una cadena de conexión Neon SIN imprimir credenciales.
 *
 * En Neon, cada rama tiene su propio compute endpoint (`ep-<palabra>-<palabra>-<id>`), y el
 * host lleva ese identificador como primera etiqueta. La variante pooled agrega `-pooler`
 * (`ep-x-y-123-pooler.<region>.aws.neon.tech`) pero apunta al MISMO endpoint, por eso se
 * normaliza. Dos cadenas con credenciales distintas pueden apuntar al mismo destino: la
 * comparación se hace por endpoint + base de datos, nunca por la cadena completa.
 */
export interface NeonTarget {
  /** Identificador del endpoint (sin `-pooler`), en minúsculas. */
  endpointId: string | null
  /** Host normalizado sin `-pooler`. */
  host: string
  database: string
  pooled: boolean
  isNeonHost: boolean
}

const ENDPOINT_RE = /^(ep-[a-z0-9-]+?)(-pooler)?$/

export function parseNeonTarget(url: string): NeonTarget | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") return null
  const host = parsed.hostname.toLowerCase()
  if (!host) return null
  const [first, ...rest] = host.split(".")
  const match = ENDPOINT_RE.exec(first)
  // Neon también admite `?options=endpoint%3D<id>` (clientes sin SNI).
  const optionEndpoint = /endpoint=([a-z0-9-]+)/i.exec(parsed.searchParams.get("options") ?? "")?.[1]?.toLowerCase()
  const endpointId = optionEndpoint ?? (match ? match[1] : null)
  const pooled = Boolean(match?.[2])
  const normalizedFirst = match ? match[1] : first
  return {
    endpointId,
    host: [normalizedFirst, ...rest].join("."),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, "")) || "",
    pooled,
    isNeonHost: host.endsWith(".neon.tech"),
  }
}

export type TargetCheck =
  | { ok: true; reasons: string[] }
  | { ok: false; reasons: string[] }

/**
 * Comprueba que `testUrl` sea un destino Neon distinto de producción.
 * Falla cerrado: sin URL de producción local con la que comparar, no se autoriza.
 */
export function checkIsolatedTarget(testUrl: string | undefined, productionUrl: string | undefined): TargetCheck {
  const reasons: string[] = []
  if (!testUrl) return { ok: false, reasons: ["E2E_DATABASE_URL no está definida"] }
  const test = parseNeonTarget(testUrl)
  if (!test) return { ok: false, reasons: ["E2E_DATABASE_URL no tiene un formato postgres:// válido"] }
  if (!test.isNeonHost) reasons.push("E2E_DATABASE_URL no apunta a un host *.neon.tech")
  if (!test.endpointId) reasons.push("No se pudo identificar el endpoint Neon de E2E_DATABASE_URL")
  if (!productionUrl) {
    reasons.push("No hay DATABASE_URL local de producción para comparar (falla cerrado)")
    return { ok: false, reasons }
  }
  const prod = parseNeonTarget(productionUrl)
  if (!prod) {
    reasons.push("DATABASE_URL local no se pudo interpretar (falla cerrado)")
    return { ok: false, reasons }
  }
  if (test.endpointId && prod.endpointId && test.endpointId === prod.endpointId) {
    reasons.push("E2E_DATABASE_URL usa el MISMO endpoint Neon que producción")
  }
  if (test.host === prod.host) reasons.push("E2E_DATABASE_URL usa el mismo host (normalizado) que producción")
  if (reasons.length > 0) return { ok: false, reasons }
  return {
    ok: true,
    reasons: [
      "endpoint Neon distinto al de producción (comparación normalizada pooled/direct)",
      `base de datos ${test.database === prod.database ? "con el mismo nombre (normal en ramas Neon)" : "con distinto nombre"}`,
    ],
  }
}

/** Lee DATABASE_URL de `.env.local` sin exponerla (solo para comparar destinos). */
export function readLocalDatabaseUrl(root: string): string | undefined {
  const file = path.join(root, ".env.local")
  if (!existsSync(file)) return undefined
  const line = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .find((l) => /^\s*DATABASE_URL\s*=/.test(l))
  return line?.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "") || undefined
}

/** Forma segura de mostrar un endpoint: `ep-…-1a2b`. */
export function redactEndpoint(endpointId: string | null): string {
  if (!endpointId) return "(desconocido)"
  return `ep-…-${endpointId.slice(-4)}`
}
