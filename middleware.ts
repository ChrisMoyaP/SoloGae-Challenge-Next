import { NextRequest, NextResponse } from "next/server"
import { checkRateLimit } from "@/lib/rateLimit"
import { isDemoMode, isMockServerEnabled } from "@/mock/guard"
import { demoBlock } from "@/lib/demoGuard"
import { getEventConfig } from "@/constants/events"
import { hasQueryWindowOpened } from "@/constants/queryWindow"

const ADMIN_ROUTES = ["/api/setup", "/api/snapshot", "/api/ingest-matches", "/api/match-debug", "/api/jobs"]

/** Antes de la ventana de consultas las API públicas no llegan a la base (salvo contacto, que no la usa). */
function publicDataClosed(): boolean {
  try {
    return !hasQueryWindowOpened(Date.now(), getEventConfig())
  } catch {
    return false // configuración inválida: cada ruta ya informa su propio error
  }
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl
  const mock = isMockServerEnabled()
  const demo = isDemoMode()

  if (demo) {
    const blocked = demoBlock(pathname, req.method)
    if (blocked) return blocked
  }
  // Páginas /admin fuera de la DEMO: sin cambios (el matcher las incluye solo para la DEMO).
  if (!pathname.startsWith("/api/")) return NextResponse.next()

  // RF-88: las rutas del simulador no existen fuera de `pnpm dev:mock`.
  if (pathname === "/api/mock" || pathname.startsWith("/api/mock/")) {
    if (!mock) return NextResponse.json({ error: "No encontrado" }, { status: 404 })
    return NextResponse.next()
  }

  // RF-57: comparación por segmento completo. Antes "/api/snapshot" también capturaba
  // la ruta pública "/api/snapshots" y la limitaba a 5 req/min.
  const isAdminRoute =
    ADMIN_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`)) ||
    pathname.startsWith("/api/admin/")

  // RF-88: en simulación no se ejecutan procesos reales (snapshot, ingesta, setup, depuración).
  if (mock && ADMIN_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))) {
    return NextResponse.json(
      { error: "Proceso deshabilitado en el modo simulación: no se ejecutan tareas reales." },
      { status: 403 },
    )
  }

  if (!mock && !demo && !isAdminRoute && pathname !== "/api/contact" && publicDataClosed()) {
    return NextResponse.json({ error: "Los datos estarán disponibles al comenzar el torneo." }, { status: 503, headers: { "Cache-Control": "no-store" } })
  }

  // La revisión manual del modo simulación recorre muchas páginas seguidas: límite más holgado.
  const limit = mock ? (isAdminRoute ? 60 : 1_000) : isAdminRoute ? 5 : 60
  const bucketId = isAdminRoute ? `admin:${pathname}` : "api:public"

  const res = checkRateLimit(req, {
    bucketId,
    limit,
    windowMs: 60_000,
  })

  if (!res.allowed) {
    return NextResponse.json(
      {
        error: "Demasiadas solicitudes. Por favor, espera unos segundos.",
        retryAfter: res.resetSeconds,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(res.resetSeconds),
          "X-RateLimit-Limit": String(res.limit),
          "X-RateLimit-Remaining": "0",
        },
      },
    )
  }

  const response = NextResponse.next()
  // Simulación: los datos cambian al mover la fecha o el escenario; el navegador no debe reutilizar
  // respuestas (stale-while-revalidate mostraría datos del escenario anterior).
  if (mock) response.headers.set("Cache-Control", "no-store")
  if (demo) response.headers.set("X-Robots-Tag", "noindex, nofollow")
  response.headers.set("X-RateLimit-Limit", String(res.limit))
  response.headers.set("X-RateLimit-Remaining", String(res.remaining))
  return response
}

export const config = {
  matcher: ["/api/:path*", "/admin/:path*", "/admin"],
}
