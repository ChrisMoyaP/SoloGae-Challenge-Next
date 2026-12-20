// RF-C7-09 — Cierre del torneo: envoltorio del procedimiento del ciclo 6 (/api/admin/closure, sin cambios).
//
//   node scripts/admin/closure.mjs status  --target <url>
//   node scripts/admin/closure.mjs preview --target <url>
//   node scripts/admin/closure.mjs capture --target <url> --actor "Nombre" --confirm
//   node scripts/admin/closure.mjs resolve --target <url> --actor "Nombre" --confirm --riot-id "Nombre#TAG" \
//        --tier GOLD --rank II --lp 40 --wins 10 --losses 8 --evidence "..."   (o --unranked)
//   node scripts/admin/closure.mjs approve --target <url> --actor "Nombre" --confirm
//
// Detalle del procedimiento: docs/CIERRE_TORNEO.md.
import { AdminScriptError, callApi, logResult, main, parseArgs, printJson, readSecret, requireWrite, resolveTarget } from "./lib.mjs"

const READ = ["status", "preview"]
const WRITE = ["capture", "resolve", "approve"]

await main(async () => {
  const { action, flags } = parseArgs(process.argv.slice(2))
  if (![...READ, ...WRITE].includes(action)) throw new AdminScriptError(`Uso: closure.mjs <${[...READ, ...WRITE].join("|")}> --target <url> ...`)
  const target = resolveTarget(flags)
  const secret = readSecret(["ADMIN_CLOSURE_SECRET"])
  console.log(`[admin] destino: ${target.origin} (${target.kind}) · cierre: ${action}`)
  if (action === "status") {
    const res = await callApi(target, "/api/admin/closure", { secret })
    printJson(`cierre (${res.status})`, res.data)
    return res.ok ? 0 : 1
  }
  if (action === "preview") {
    const res = await callApi(target, "/api/admin/closure", { method: "POST", body: { action: "preview" }, secret })
    printJson(`vista previa (${res.status})`, res.data)
    return res.ok ? 0 : 1
  }
  const write = requireWrite(flags)
  if (!write.confirmed) {
    console.log("[admin] Simulación: agrega --confirm y --actor para ejecutar. No se hizo nada.")
    return 0
  }
  let body
  if (action === "resolve") {
    const [gameName, tagLine] = String(flags["riot-id"] ?? "").split("#")
    if (!gameName || !tagLine) throw new AdminScriptError("--riot-id \"Nombre#TAG\" es obligatorio.")
    const soloQ = flags.unranked === true ? null : { tier: String(flags.tier ?? ""), rank: String(flags.rank ?? ""), lp: Number(flags.lp), wins: Number(flags.wins), losses: Number(flags.losses) }
    body = { action, gameName: gameName.trim(), tagLine: tagLine.trim(), soloQ, evidence: typeof flags.evidence === "string" ? flags.evidence : "" }
  } else {
    body = action === "approve" ? { action, actor: write.actor, confirm: true } : { action }
  }
  const res = await callApi(target, "/api/admin/closure", { method: "POST", body, secret })
  logResult({ script: "closure", action, target: target.origin, kind: target.kind, actor: write.actor, status: res.status })
  printJson(`respuesta (${res.status})`, res.data)
  return res.ok ? 0 : 1
})
