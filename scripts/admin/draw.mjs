// RF-C7-09 — Sorteo de El Constante con verificación de destino (reutiliza runConstantDraw y
// recordConstantDraw de scripts/admin/draw-record.mjs; constant-draw.mjs sigue disponible).
//
// Simulación (no escribe):
//   node scripts/admin/draw.mjs --seed "<semilla pública>" --candidate "NombreA#TAG|Alias A" --candidate "NombreB#TAG|Alias B"
// Registro inmutable (una vez por periodo):
//   ... --event-key "<startIso>|<endIso>" --actor "Nombre" --confirm [--production]
// Destino: rama aislada verificada por defecto; producción con --production + ADMIN_DATABASE_URL.
import { runConstantDraw } from "../../src/lib/constantDraw.ts"
import { recordConstantDraw } from "./draw-record.mjs"
import { AdminScriptError, connectAdminDb, logResult, main, requireWrite } from "./lib.mjs"

const argv = process.argv.slice(2)
const values = (flag) => argv.flatMap((a, i) => (a === flag && argv[i + 1] ? [argv[i + 1]] : []))
const flags = {
  confirm: argv.includes("--confirm"),
  production: argv.includes("--production"),
  actor: values("--actor")[0],
}

await main(async () => {
  const seed = values("--seed")[0] ?? ""
  if (seed.length < 8) throw new AdminScriptError("--seed debe ser una semilla pública (mínimo 8 caracteres).")
  const candidates = values("--candidate").map((raw) => {
    const [riotId, alias] = raw.split("|")
    const [gameName, tagLine] = (riotId ?? "").split("#")
    if (!gameName || !tagLine) throw new AdminScriptError(`Candidato inválido: ${raw} (formato Nombre#TAG|Alias)`)
    return { gameName: gameName.trim(), tagLine: tagLine.trim(), alias: alias?.trim() || gameName.trim() }
  })
  if (candidates.length < 2) throw new AdminScriptError("Se requieren al menos dos --candidate.")
  const result = runConstantDraw(candidates, seed)
  console.log("[sorteo] método:", result.method)
  console.log("[sorteo] sha256:", result.digest, "→ índice", result.index)
  console.log("[sorteo] GANADOR:", `${result.winner.gameName}#${result.winner.tagLine}`)
  const write = requireWrite(flags)
  if (!write.confirmed) {
    console.log("[sorteo] Simulación: no se registró nada (usa --event-key, --actor y --confirm).")
    return 0
  }
  const eventKey = values("--event-key")[0]
  if (!eventKey || !eventKey.includes("|")) throw new AdminScriptError("--event-key \"<startIso>|<endIso>\" es obligatorio para registrar.")
  const db = await connectAdminDb(flags)
  console.log(`[sorteo] destino: ${db.label}`)
  const { recorded } = await recordConstantDraw(db.sql, { eventKey, result, seed })
  logResult({ script: "draw", target: db.kind, actor: write.actor, eventKey, winner: `${result.winner.gameName}#${result.winner.tagLine}`, digest: result.digest, recorded })
  console.log(recorded ? "[sorteo] Registrado." : "[sorteo] Ya existía un sorteo para este periodo: NO se modificó.")
  return 0
})
