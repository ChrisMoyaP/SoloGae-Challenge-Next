"use client"

import { useCallback, useEffect, useState } from "react"
import { getDataDragonDataUrl, getRuneImageUrl } from "@/utils/dataDragon"

interface RuneEntry {
  id: number
  icon: string
  slots: { runes: { id: number; icon: string }[] }[]
}

let cache: RuneEntry[] | null = null
let pending: Promise<RuneEntry[] | null> | null = null

function loadRunes(): Promise<RuneEntry[] | null> {
  if (cache) return Promise.resolve(cache)
  pending ??= fetch(getDataDragonDataUrl("runesReforged.json"))
    .then((r) => (r.ok ? (r.json() as Promise<RuneEntry[]>) : null))
    .catch(() => null)
    .then((data) => {
      cache = data
      if (!data) pending = null // permite reintentar en el próximo montaje
      return data
    })
  return pending
}

/** Icono de una runa por id (Data Dragon). Una sola descarga compartida por Ranking y Perfil. */
export function useRuneIcons(): (perkId: number | null) => string | null {
  const [runes, setRunes] = useState<RuneEntry[] | null>(cache)
  useEffect(() => {
    let active = true
    void loadRunes().then((data) => { if (active && data) setRunes(data) })
    return () => { active = false }
  }, [])
  return useCallback((perkId) => {
    if (!perkId || !runes) return null
    for (const style of runes) {
      if (style.id === perkId) return getRuneImageUrl(style.icon)
      for (const slot of style.slots) {
        const rune = slot.runes.find((r) => r.id === perkId)
        if (rune) return getRuneImageUrl(rune.icon)
      }
    }
    return null
  }, [runes])
}
