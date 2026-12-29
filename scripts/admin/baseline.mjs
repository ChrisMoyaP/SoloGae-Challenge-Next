// RF-C7-04 / RF-C7-09 — Línea base del torneo (ADMIN_CLOSURE_SECRET).
//
//   node scripts/admin/baseline.mjs status  --target <url>
//   node scripts/admin/baseline.mjs capture --target <url> --actor "Nombre" --confirm
//   node scripts/admin/baseline.mjs resolve --target <url> --actor "Nombre" --confirm \
//        --riot-id "Nombre#TAG" --tier GOLD --rank II --lp 40 --wins 10 --losses 8 --evidence "Cómo se verificó"
//        (sin clasificación: --unranked en lugar de --tier/--rank/--lp/--wins/--losses)
//   node scripts/admin/baseline.mjs approve --target <url> --actor "Nombre" --confirm
//
// La aprobación BLOQUEA la línea base (no se vuelve a sobrescribir). Repetirla no cambia nada.
import { AdminScriptError, callApi, logResult, main, parseArgs, printJson, readSecret, requireWrite, resolveTarget } from "./lib.mjs"

const ACTIONS = ["status", "capture", "resolve", "approve"]

function buildResolveBody(flags, actor) {
  const [gameName, tagLine] = String(flags["riot-id"] ?? "").split("#")
  if (!gameName || !tagLine) throw new AdminScriptError("--riot-id \"Nombre#TAG\" es obligatorio.")
  const evidence = typeof flags.evidence === "string" ? flags.evidence : ""
  const soloQ = flags.unranked === true
    ? null
    : { tier: String(flags.tier ?? ""), rank: String(flags.rank ?? ""), lp: Number(flags.lp), wins: Number(flags.wins), losses: Number(flags.losses) }
  return { action: "resolve", gameName: gameName.trim(), tagLine: tagLine.trim(), soloQ, evidence, actor }
}

await main(async () => {
  const { action, flags } = parseArgs(process.argv.slice(2))
  if (!ACTIONS.includes(action)) throw new AdminScriptError(`Uso: baseline.mjs <${ACTIONS.join("|")}> --target <url> ...`)
  const target = resolveTarget(flags)
  const secret = readSecret(["ADMIN_CLOSURE_SECRET"])
  console.log(`[admin] destino: ${target.origin} (${target.kind}) · línea base: ${action}`)
  if (action === "status") {
    const res = await callApi(target, "/api/admin/baseline", { secret })
    printJson(`línea base (${res.status})`, res.data)
    return res.ok ? 0 : 1
  }
  const write = requireWrite(flags)
  if (!write.confirmed) {
    console.log("[admin] Simulación: agrega --confirm y --actor para ejecutar. No se hizo nada.")
    return 0
  }
  const body = action === "resolve" ? buildResolveBody(flags, write.actor) : action === "approve" ? { action, actor: write.actor, confirm: true } : { action }
  const res = await callApi(target, "/api/admin/baseline", { method: "POST", body, secret })
  logResult({ script: "baseline", action, target: target.origin, kind: target.kind, actor: write.actor, status: res.status, riotId: body.gameName ? `${body.gameName}#${body.tagLine}` : null })
  printJson(`respuesta (${res.status})`, res.data)
  return res.ok ? 0 : 1
})
