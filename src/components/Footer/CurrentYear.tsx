"use client"

import { useEffect, useState } from "react"

/**
 * Año actual. Las páginas estáticas se generan en el build, así que el valor inicial
 * es el año del build y se corrige en el navegador al montar.
 */
export default function CurrentYear() {
  const [year, setYear] = useState(() => new Date().getFullYear())

  useEffect(() => {
    setYear(new Date().getFullYear())
  }, [])

  return <>{year}</>
}
