"use client"

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import "./styles.css"

/**
 * RF-91 — Icono de información con tooltip accesible.
 *
 * - Escritorio: se abre al pasar el mouse o al enfocar con el teclado (Tab).
 * - Táctil / clic: un toque lo fija abierto; otro toque lo cierra.
 * - Se cierra con Escape, al tocar fuera o al perder el foco (si no está fijado).
 * - Posición fija calculada desde el botón: no lo recorta el contenedor y no desplaza el layout.
 * - Con `trigger`, ese contenido reemplaza al icono y el panel se monta en <body> (dentro de un contenedor
 *   con container queries, `position: fixed` dejaría de ser relativo a la ventana).
 */
interface Props {
  label: string
  title?: string
  children: ReactNode
  trigger?: ReactNode
  triggerClassName?: string
}

export default function InfoTooltip({ label, title, children, trigger, triggerClassName }: Props) {
  const id = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Evita que devolver el foco al botón tras Escape vuelva a abrir el tooltip (RF-112). */
  const skipFocusOpen = useRef(false)
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null)

  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = null
  }
  const close = useCallback(() => {
    cancelClose()
    setOpen(false)
    setPinned(false)
  }, [])
  const softClose = () => {
    if (pinned) return
    cancelClose()
    closeTimer.current = setTimeout(() => setOpen(false), 120)
  }

  const place = useCallback(() => {
    const btn = buttonRef.current
    if (!btn) return
    const r = btn.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    // Área visible: bajo la barra superior fija y sobre la barra de pestañas móvil.
    const visibleTop = (document.querySelector(".sg-navbar")?.getBoundingClientRect().bottom ?? 0) + 8
    const tabbar = document.querySelector(".sg-mobile-tabbar")?.getBoundingClientRect()
    const visibleBottom = (tabbar && tabbar.height > 0 && tabbar.top < window.innerHeight ? tabbar.top : window.innerHeight) - 8
    const width = Math.min(340, vw - 16)
    const left = Math.min(Math.max(8, r.left + r.width / 2 - width / 2), vw - width - 8)
    const natural = tipRef.current?.scrollHeight ?? 0
    const spaceBelow = visibleBottom - (r.bottom + 8)
    const spaceAbove = r.top - 8 - visibleTop
    const placeAbove = natural > spaceBelow && spaceAbove > spaceBelow
    const maxHeight = Math.min(460, Math.max(120, placeAbove ? spaceAbove : spaceBelow))
    const height = Math.min(natural, maxHeight)
    setPos({ top: placeAbove ? r.top - 8 - height : r.bottom + 8, left, width, maxHeight })
  }, [])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close()
        skipFocusOpen.current = true
        buttonRef.current?.focus()
        skipFocusOpen.current = false
      }
    }
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node
      if (buttonRef.current?.contains(t) || tipRef.current?.contains(t)) return
      close()
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onPointer)
    window.addEventListener("resize", place)
    window.addEventListener("scroll", place, true)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onPointer)
      window.removeEventListener("resize", place)
      window.removeEventListener("scroll", place, true)
    }
  }, [open, close, place])

  useEffect(() => () => cancelClose(), [])

  const panel = open && (
    <div
      ref={tipRef}
      id={id}
      role="tooltip"
      className="info-tip-pop"
      style={pos ? { top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight } : { visibility: "hidden", top: 0, left: 0 }}
      onMouseEnter={cancelClose}
      onMouseLeave={softClose}
    >
      {title && <strong className="info-tip-title">{title}</strong>}
      {children}
    </div>
  )

  return (
    <span className="info-tip">
      <button
        ref={buttonRef}
        type="button"
        className={trigger ? triggerClassName : "info-tip-btn"}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => { cancelClose(); setOpen(true) }}
        onMouseLeave={softClose}
        onFocus={() => { if (!skipFocusOpen.current) setOpen(true) }}
        onBlur={() => { if (!pinned) setOpen(false) }}
        onClick={() => {
          cancelClose()
          if (open && pinned) close()
          else { setOpen(true); setPinned(true) }
        }}
      >
        {trigger ?? (
          <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
            <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <rect x="9.1" y="8.4" width="1.8" height="6" rx="0.9" fill="currentColor" />
            <circle cx="10" cy="5.6" r="1.15" fill="currentColor" />
          </svg>
        )}
      </button>
      {trigger && panel ? createPortal(panel, document.body) : panel}
    </span>
  )
}
