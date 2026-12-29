"use client"

import { useState, type ReactNode } from "react"
import { pageItems } from "./pageItems"
import "./styles.css"

interface PagerProps {
  page: number
  totalPages: number
  onChange: (page: number) => void
  /** Nombre accesible del paginador (p. ej. "Páginas del historial"). */
  label: string
  /** Solo flechas y "2 / 8": para tarjetas angostas. */
  compact?: boolean
  testId?: string
}

/** Paginador común. Se oculta si todo cabe en una página. */
export function Pager({ page, totalPages, onChange, label, compact, testId }: PagerProps) {
  if (totalPages <= 1) return null
  const step = (to: number, name: string, text: string, disabled: boolean) => (
    <button type="button" className="sg-btn sg-btn-secondary" aria-label={compact ? name : undefined} disabled={disabled} onClick={() => onChange(to)}>
      {text}
    </button>
  )
  return (
    <nav className={compact ? "pg-pages pg-compact" : "pg-pages"} aria-label={label} data-testid={testId}>
      {step(page - 1, "Página anterior", compact ? "‹" : "← Anterior", page === 1)}
      {compact ? (
        <span className="pg-count" aria-live="polite">{page} / {totalPages}</span>
      ) : (
        pageItems(page, totalPages).map((p, i) =>
          p === null ? (
            <span key={`salto-${i}`} className="pg-gap" aria-hidden="true">…</span>
          ) : (
            <button
              key={p}
              type="button"
              className="sg-btn sg-btn-secondary pg-page"
              aria-label={`Página ${p}`}
              aria-current={p === page ? "page" : undefined}
              onClick={() => onChange(p)}
            >
              {p}
            </button>
          ),
        )
      )}
      {step(page + 1, "Página siguiente", compact ? "›" : "Siguiente →", page === totalPages)}
    </nav>
  )
}

interface PagedProps<T> extends Pick<PagerProps, "label" | "compact" | "testId"> {
  items: readonly T[]
  size: number
  children: (items: T[], offset: number) => ReactNode
}

/**
 * Lista paginada en el cliente. Todas las páginas ocupan la misma celda (las demás, invisibles y sin
 * foco): el alto es siempre el de la más alta, así cambiar de página no mueve nada.
 */
export function Paged<T>({ items, size, children, ...pager }: PagedProps<T>) {
  const [selected, setSelected] = useState(1)
  const totalPages = Math.ceil(items.length / size)
  const page = Math.min(selected, Math.max(totalPages, 1))
  return (
    <div>
      <div className="pg-stack">
        {Array.from({ length: totalPages }, (_, i) => (
          <div key={i} className={i + 1 === page ? undefined : "pg-off"}>
            {children(items.slice(i * size, (i + 1) * size), i * size)}
          </div>
        ))}
      </div>
      <Pager {...pager} page={page} totalPages={totalPages} onChange={setSelected} />
    </div>
  )
}
