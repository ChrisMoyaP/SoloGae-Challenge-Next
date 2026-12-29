// RF-72 — Sorteo de desempate de El Constante. SOLO para la administración, al cierre del torneo.
//
// Simulación (no escribe nada):
//   node scripts/admin/constant-draw.mjs --seed "<semilla pública>" \
//     --candidate "NombreA#TAG|Alias A" --candidate "NombreB#TAG|Alias B"
// Registro definitivo (inmutable) en la base indicada EXPLÍCITAMENTE por DRAW_DATABASE_URL:
//   ... --event-key "<startIso>|<endIso>" --record --confirm
//
// - Los candidatos deben ser exactamente los empatados en el primer lugar que muestra /stats.
// - La semilla debe ser pública e impredecible y conocerse DESPUÉS de fijar los candidatos.
// - El script nunca imprime la cadena de conexión.
import { neon } from "@neondatabase/serverless"
import { runConstantDraw } from "../../src/lib/constantDraw.ts"
import { recordConstantDraw } from "./draw-record.mjs"

const args = process.argv.slice(2)
const values = (flag) => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]] : []))
const has = (flag) => args.includes(flag)

const seed = values("--seed")[0] ?? ""
const candidates = values("--candidate").map((raw) => {
  const [riotId, alias] = raw.split("|")
  const [gameName, tagLine] = (riotId ?? "").split("#")
  if (!gameName || !tagLine) throw new Error(`Candidato inválido: ${raw} (formato Nombre#TAG|Alias)`)
  return { gameName: gameName.trim(), tagLine: tagLine.trim(), alias: alias?.trim() || gameName.trim() }
})

const result = runConstantDraw(candidates, seed)
console.log("[sorteo] método:", result.method)
console.log("[sorteo] candidatos (orden verificable):", result.candidates.map((c) => `${c.gameName}#${c.tagLine}`).join(", "))
console.log("[sorteo] sha256:", result.digest, "→ índice", result.index)
console.log("[sorteo] GANADOR:", `${result.winner.gameName}#${result.winner.tagLine}`)

if (!has("--record")) {
  console.log("[sorteo] Simulación: no se registró nada (usa --record --confirm).")
  process.exit(0)
}
const eventKey = values("--event-key")[0]
const url = process.env.DRAW_DATABASE_URL
if (!has("--confirm") || !eventKey || !url) {
  console.log("[sorteo] Para registrar se requieren --confirm, --event-key y DRAW_DATABASE_URL. Nada registrado.")
  process.exit(2)
}
const { recorded } = await recordConstantDraw(neon(url), { eventKey, result, seed })
console.log(recorded ? "[sorteo] Registrado." : "[sorteo] Ya existía un sorteo para este periodo: NO se modificó.")
