// RF-C7-09 — Estado de los trabajos programados (solo lectura).
//
//   node scripts/admin/job-status.mjs --target <url> [--production]
//
// GET /api/jobs/status con SNAPSHOT_SECRET (o SCHEDULER_SECRET). No escribe nada.
import { callApi, logResult, main, parseArgs, printJson, readSecret, resolveTarget } from "./lib.mjs"

await main(async () => {
  const { flags } = parseArgs(process.argv.slice(2))
  const target = resolveTarget(flags)
  const secret = readSecret(["SNAPSHOT_SECRET", "SCHEDULER_SECRET"])
  const res = await callApi(target, "/api/jobs/status", { secret })
  logResult({ script: "job-status", target: target.origin, kind: target.kind, status: res.status })
  printJson(`estado (${res.status})`, res.data)
  return res.ok ? 0 : 1
})
