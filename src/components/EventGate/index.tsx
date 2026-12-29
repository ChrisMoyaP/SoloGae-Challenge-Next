"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import Navbar from "@/components/Navbar"
import Welcome from "@/components/Welcome"
import { getEventConfig, type EventPhase } from "@/constants/events"
import { useEventPhase } from "@/hooks/useEventPhase"

/** Públicas: solo Reglamento y Premios. /admin queda para que la organización importe participantes (exige clave). */
const OPEN_BEFORE_START = ["/reglamento", "/premios", "/admin"]

/**
 * Antes del inicio no hay barra de navegación y cualquier otra ruta muestra la bienvenida; al llegar la
 * hora aparece sola la página pedida.
 * shortcut: usa el reloj del visitante y no cierra /api; pasar a middleware si hubiera datos que ocultar.
 */
export default function EventGate({ initialPhase, children }: { initialPhase: EventPhase; children: React.ReactNode }) {
  const event = getEventConfig()
  const phase = useEventPhase(event) ?? initialPhase
  const pathname = usePathname() ?? "/"

  if (phase !== "before") return <><Navbar /><div className="sg-app-shell">{children}</div></>
  const open = OPEN_BEFORE_START.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  return (
    <div className="sg-app-shell sg-prestart">
      {open ? <><div className="sg-container sg-welcome-back"><Link href="/" className="sg-btn-ghost">← Volver al contador</Link></div>{children}</> : <Welcome event={event} />}
    </div>
  )
}
