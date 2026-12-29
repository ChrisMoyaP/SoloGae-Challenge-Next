// RF-C7-05 / RF-C7-09 — Pozo del torneo (ADMIN_CLOSURE_SECRET).
//
//   node scripts/admin/pool.mjs status --target <url>
//   node scripts/admin/pool.mjs freeze --target <url> --actor "Nombre" --confirm [--notes "..."] [--production]
//
// Congelar: participantes confirmados (inscripción no retirada) × $15.000, una sola vez por edición y
// solo desde el inicio del torneo. Repetirlo devuelve el pozo ya congelado sin cambios.
import { AdminScriptError, callApi, logResult, main, parseArgs, printJson, readSecret, requireWrite, resolveTarget } from "./lib.mjs"

await main(async () => {
  const { action, flags } = parseArgs(process.argv.slice(2))
  if (action !== "status" && action !== "freeze") throw new AdminScriptError("Uso: pool.mjs <status|freeze> --target <url> ...")
  const target = resolveTarget(flags)
  const secret = readSecret(["ADMIN_CLOSURE_SECRET"])
  console.log(`[admin] destino: ${target.origin} (${target.kind}) · pozo: ${action}`)
  if (action === "status") {
    const res = await callApi(target, "/api/admin/pool", { secret })
    printJson(`pozo (${res.status})`, res.data)
    return res.ok ? 0 : 1
  }
  const write = requireWrite(flags)
  if (!write.confirmed) {
    const res = await callApi(target, "/api/admin/pool", { secret })
    printJson("Simulación (no se congeló nada). Pozo actual", res.data)
    return 0
  }
  const notes = typeof flags.notes === "string" ? flags.notes : undefined
  const res = await callApi(target, "/api/admin/pool", { method: "POST", body: { action: "freeze", actor: write.actor, confirm: true, notes }, secret })
  logResult({ script: "pool", action, target: target.origin, kind: target.kind, actor: write.actor, status: res.status, participants: res.data?.pool?.participants ?? null, alreadyFrozen: res.data?.alreadyFrozen ?? null })
  printJson(`respuesta (${res.status})`, res.data)
  return res.ok ? 0 : 1
})
