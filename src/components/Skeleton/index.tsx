"use client"

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import "./styles.css"

/** Espera máxima del grupo: pasado este tiempo se muestra lo que ya llegó. */
export const MAX_WAIT_MS = 4000

interface Group {
  ready: boolean
  track: (id: string, pending: boolean) => void
}

// Sin grupo, cada componente espera solo sus propios datos.
const GroupContext = createContext<Group>({ ready: true, track: () => {} })

/**
 * Indica si el componente debe mostrar su skeleton: mientras carga lo suyo o mientras falte algún
 * otro miembro de su `LoadingGroup` (en la primera carga).
 */
export function useLoading(pending?: boolean): boolean {
  const { ready, track } = useContext(GroupContext)
  const id = useId()
  const own = pending === true
  useLayoutEffect(() => {
    track(id, own)
    return () => track(id, false)
  }, [track, id, own])
  return own || !ready
}

/**
 * Revela a la vez todo lo que contiene, cuando ningún miembro sigue cargando. Se abre una sola vez: las
 * recargas posteriores no vuelven a ocultar nada. Con `fallback`, el contenido se monta oculto detrás
 * (sus consultas y gráficos avanzan) y se muestra ese skeleton.
 */
export function LoadingGroup({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const pending = useRef(new Set<string>())
  const [count, setCount] = useState<number | null>(null)
  const [done, setDone] = useState(false)
  const track = useCallback((id: string, isPending: boolean) => {
    if (isPending) pending.current.add(id)
    else pending.current.delete(id)
    setCount(pending.current.size)
  }, [])
  // Los efectos de los hijos corren antes: aquí ya se sabe cuántos están cargando.
  useLayoutEffect(() => setCount(pending.current.size), [])
  useLayoutEffect(() => {
    if (count === 0) setDone(true)
  }, [count])
  useEffect(() => {
    const id = setTimeout(() => setDone(true), MAX_WAIT_MS)
    return () => clearTimeout(id)
  }, [])

  // Un grupo dentro de otro (pestaña dentro de una página) también cuenta para el de afuera.
  const ready = !useLoading(!done)
  const value = useMemo(() => ({ ready, track }), [ready, track])
  const content = <GroupContext.Provider value={value}>{children}</GroupContext.Provider>
  if (fallback === undefined) return content
  return (
    <div className="sk-group">
      {!ready && fallback}
      <div className={ready ? undefined : "sk-behind"}>{content}</div>
    </div>
  )
}

/** Bloques grises con la forma aproximada del contenido (`rows` filas de alto `height`). */
export function Skeleton({ rows = 1, height = "2.5rem", className = "" }: { rows?: number; height?: string; className?: string }) {
  return (
    <div className={`sk ${className}`.trim()} aria-busy="true">
      <span className="sr-only">Cargando…</span>
      {Array.from({ length: rows }, (_, i) => <span key={i} className="sk-bar" style={{ height }} aria-hidden="true" />)}
    </div>
  )
}

/** Cifra o texto corto pendiente, dentro de una línea. */
export function SkeletonText({ width = "4ch" }: { width?: string }) {
  return (
    <span aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <span className="sk-bar sk-text" style={{ width }} aria-hidden="true" />
    </span>
  )
}

/** Mientras se descarga un componente (`dynamic`): también cuenta como pendiente en su grupo. */
export function ChunkSkeleton(props: { rows?: number; height?: string; className?: string }) {
  useLoading(true)
  return <Skeleton {...props} />
}
