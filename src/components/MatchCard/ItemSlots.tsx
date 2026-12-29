"use client"
/* eslint-disable @next/next/no-img-element */

import { useState } from "react"
import { getItemImageUrl } from "@/utils/dataDragon"

/**
 * OBS-05 — Inventario de una partida (6 espacios + accesorio cuando se conoce).
 *
 * Distingue tres estados por espacio:
 *  - objeto: imagen de Data Dragon;
 *  - vacío (id 0 o ausente): el jugador no tenía objeto en ese espacio;
 *  - error: el objeto existe pero su imagen no cargó (se muestra el id para diagnóstico).
 *
 * `trinket === undefined` significa que la fuente no guarda el accesorio (partidas de Neon
 * anteriores a la columna item6): en ese caso no se dibuja el séptimo espacio.
 */
function ItemSlot({ id, label }: { id: number | null | undefined; label: string }) {
  const [failed, setFailed] = useState(false)
  if (!id || id <= 0) {
    return <span className="item-icon item-icon--empty" data-testid="item-slot-empty" aria-label={`${label}: espacio vacío`} title="Espacio vacío" />
  }
  if (failed) {
    return (
      <span className="item-icon item-icon--broken" data-testid="item-slot-broken" role="img" aria-label={`${label}: imagen no disponible (objeto ${id})`} title={`No se pudo cargar la imagen del objeto ${id}`}>
        ?
      </span>
    )
  }
  return (
    <img
      src={getItemImageUrl(id)}
      alt={`${label}: objeto ${id}`}
      className="item-icon"
      data-testid="item-slot-image"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

export default function ItemSlots({ items, trinket }: { items: (number | null | undefined)[]; trinket?: number | null }) {
  return (
    <div className="items-row" data-testid="match-items">
      {items.map((id, idx) => (
        <ItemSlot key={`${idx}-${id ?? 0}`} id={id} label={`Objeto ${idx + 1}`} />
      ))}
      {trinket !== undefined && <ItemSlot key={`t-${trinket ?? 0}`} id={trinket} label="Accesorio" />}
    </div>
  )
}
