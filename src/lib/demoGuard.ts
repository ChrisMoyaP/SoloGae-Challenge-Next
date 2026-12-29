import { NextResponse } from "next/server"

const ADMIN_ROUTES = ["/api/setup", "/api/snapshot", "/api/ingest-matches", "/api/match-debug", "/api/jobs"]
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

const isUnder = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`)

/**
 * RF-101 — Modo DEMO (DEMO_MODE=true, variable de servidor): sitio de solo lectura.
 * Bloquea páginas y rutas administrativas, procesos (setup, snapshot, ingesta/cron, depuración),
 * el importador y cualquier método de escritura. Devuelve null si la solicitud puede continuar.
 */
export function demoBlock(pathname: string, method: string): NextResponse | null {
  const noindex = { "X-Robots-Tag": "noindex, nofollow" }
  if (isUnder(pathname, "/admin")) {
    return NextResponse.json({ error: "No disponible en la demostración." }, { status: 404, headers: noindex })
  }
  if (!pathname.startsWith("/api/")) return null
  const adminOrProcess = ADMIN_ROUTES.some((r) => isUnder(pathname, r)) || pathname.startsWith("/api/admin/")
  if (adminOrProcess || !READ_METHODS.has(method.toUpperCase())) {
    return NextResponse.json(
      { error: "Deshabilitado en la demostración: sitio de solo lectura con datos de prueba." },
      { status: 403, headers: noindex },
    )
  }
  return null
}
