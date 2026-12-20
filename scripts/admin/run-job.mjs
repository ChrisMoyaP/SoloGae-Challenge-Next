// RF-C7-09 — Ejecución manual de un trabajo programado (ingesta o snapshot) mediante su endpoint.
//
//   node scripts/admin/run-job.mjs ingest   --target <url> --actor "Nombre" --confirm [--production]
//   node scripts/admin/run-job.mjs snapshot --target <url> --actor "Nombre" --confirm [--production]
//
// Usa SNAPSHOT_SECRET (uso manual). Comparte el lease con el Worker y con las rutas antiguas: si otra
// ejecución está en curso responde 409 y no hace nada. Sin --confirm solo muestra lo que haría.
import { AdminScriptError, callApi, logResult, main, parseArgs, printJson, readSecret, requireWrite, resolveTarget } from "./lib.mjs"

await main(async () => {
  const { action, flags } = parseArgs(process.argv.slice(2))
  if (action !== "ingest" && action !== "snapshot") throw new AdminScriptError("Uso: run-job.mjs <ingest|snapshot> --target <url> --actor <nombre> --confirm")
  const target = resolveTarget(flags)
  const write = requireWrite(flags)
  console.log(`[admin] destino: ${target.origin} (${target.kind}) · trabajo: ${action}`)
  if (!write.confirmed) {
    console.log("[admin] Simulación: agrega --confirm y --actor para ejecutar. No se hizo nada.")
    return 0
  }
  const secret = readSecret(["SNAPSHOT_SECRET"])
  const res = await callApi(target, `/api/jobs/${action}`, { method: "POST", body: {}, secret })
  logResult({ script: "run-job", job: action, target: target.origin, kind: target.kind, actor: write.actor, status: res.status, result: res.data?.status ?? null, errorCode: res.data?.errorCode ?? null })
  printJson(`respuesta (${res.status})`, res.data)
  if (res.status === 409) console.log("[admin] Otra ejecución tiene el lease: se omitió (es seguro reintentar más tarde).")
  return res.ok || res.status === 409 ? 0 : 1
})
