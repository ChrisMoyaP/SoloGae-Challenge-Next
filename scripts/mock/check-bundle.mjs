#!/usr/bin/env node
/**
 * RF-88 — Verifica que un build de producción no incluya el simulador en el código público:
 * ni el panel, ni el reloj simulado, ni el reproductor local, ni los datos ficticios.
 *
 *   node scripts/mock/check-bundle.mjs [carpetaDelBuild=.next]
 *
 * Recorre <build>/static (lo que se sirve al navegador). Sale con código 1 si encuentra algo.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

const dist = process.argv[2] ?? ".next"
const staticDir = path.join(dist, "static")
if (!existsSync(staticDir)) {
  console.error(`[check-bundle] No existe ${staticDir}. Ejecuta antes pnpm build:isolated.`)
  process.exit(2)
}

/** Marcadores que solo existen en el código del simulador o en los datos ficticios. */
const MARKERS = [
  "MODO SIMULACI", // texto del indicador (con o sin escape unicode de la Ó)
  "mockp-badge", // clases del panel
  "Restablecer simulaci",
  "sologae-mock-clock",
  "__sologaeClockOffset",
  "__SOLOGAE_MOCK__",
  "/api/mock/",
  "sim-puuid-",
  "KrakenAzul",
]

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) yield* files(p)
    else yield p
  }
}

const hits = []
let scanned = 0
for (const file of files(staticDir)) {
  if (/(^|[\/])(matches|participants|snapshots|streams)\.json$/.test(file)) hits.push(`${file}: archivo de datos ficticios`)
  if (!/\.(js|css|html|json|txt)$/.test(file)) continue
  scanned++
  const text = readFileSync(file, "utf8")
  for (const m of MARKERS) if (text.includes(m)) hits.push(`${path.relative(dist, file)}: contiene "${m}"`)
}

if (hits.length) {
  console.error(`[check-bundle] El build público contiene código o datos del modo simulación:\n  ${hits.join("\n  ")}`)
  process.exit(1)
}
console.log(`[check-bundle] OK: ${scanned} archivos públicos revisados en ${staticDir}, sin rastros del modo simulación.`)
