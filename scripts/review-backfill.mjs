#!/usr/bin/env node
/**
 * Recuperación única de estadísticas (SoloGae Score) en la rama Neon "revision-real". Nunca en producción.
 *
 *   node scripts/review-backfill.mjs status                     cuenta lo pendiente (sin Riot, sin escribir)
 *   node scripts/review-backfill.mjs run --confirm [--max 25]   recupera un lote; repetir para continuar
 *   node scripts/review-backfill.mjs evaluate                   muestra las notas por rol (sin Riot, sin escribir)
 *
 * - Destino verificado con el compute: distinto de producción y exactamente REVIEW_BRANCH_ID.
 * - Presupuesto compartido (riot_request_budget) con un tope propio de 40 solicitudes cada 2 min: deja libre
 *   la mitad del cupo interno (80) para la ingesta y los snapshots automáticos.
 */
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const ROOT = path.resolve(import.meta.dirname, "..")
if (!process.execArgv.includes("--experimental-transform-types")) {
  const r = spawnSync(process.execPath, ["--experimental-transform-types", "--no-warnings", import.meta.filename, ...process.argv.slice(2)], { stdio: "inherit" })
  process.exit(r.status ?? 1)
}

// Resuelve el alias "@/" y los imports sin extensión del código del sitio.
registerHooks({
  resolve(specifier, context, next) {
    const fromSource = context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules")
    const base = specifier.startsWith("@/") ? path.join(ROOT, "src", specifier.slice(2))
      : fromSource && /^\.\.?\//.test(specifier) ? path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier) : null
    const file = base && [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((f) => existsSync(f) && statSync(f).isFile())
    if (file?.endsWith(".json")) return { url: pathToFileURL(file).href, importAttributes: { type: "json" }, shortCircuit: true }
    return next(file ? pathToFileURL(file).href : specifier, context)
  },
})

function readEnv(name) {
  const file = path.join(ROOT, name)
  const out = {}
  if (!existsSync(file)) return out
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
  return out
}
function fail(msg) {
  console.error(`[recuperacion] ${msg}`)
  process.exit(1)
}

const [action = "status", ...rest] = process.argv.slice(2)
if (!["status", "run", "evaluate"].includes(action)) fail("Uso: status | run --confirm [--max N] | evaluate")
const review = readEnv(".env.revision.local")
if (!review.REVIEW_DATABASE_URL || !review.REVIEW_BRANCH_ID) fail("Falta .env.revision.local.")
process.env.E2E_DATABASE_URL = review.REVIEW_DATABASE_URL
const { connectVerifiedTestingDb } = await import("./testing-db/connection.mjs")
const { sql, endpoint } = await connectVerifiedTestingDb()
const [ids] = await sql`SELECT current_setting('neon.branch_id', true) AS branch`
if (String(ids?.branch ?? "") !== review.REVIEW_BRANCH_ID) fail("La rama no es revision-real: no se hizo nada.")
console.log(`[recuperacion] destino verificado: ${endpoint}, rama …${review.REVIEW_BRANCH_ID.slice(-4)}`)

// Desde aquí, el código del sitio usa esa misma base verificada.
process.env.DATABASE_URL = review.REVIEW_DATABASE_URL
for (const k of ["DEMO_MODE", "SOLOGAE_MOCK", "NEXT_PUBLIC_SOLOGAE_MOCK"]) delete process.env[k]
const load = (p) => import(pathToFileURL(path.join(ROOT, p)).href)
const { loadPendingRows, groupByMatch, runStatsBackfill } = await load("src/lib/ingest/backfillStats.ts")

async function status() {
  const [t] = await sql`SELECT COUNT(*)::int AS filas, COUNT(DISTINCT match_id)::int AS partidas FROM match_participants`
  const rows = await loadPendingRows()
  console.log(`[recuperacion] guardadas: ${t.filas} filas, ${t.partidas} partidas únicas · pendientes: ${rows.length} filas, ${groupByMatch(rows).size} partidas únicas`)
}

/** Huella de todo lo que NO debe cambiar en las filas existentes al empezar. */
async function fingerprint(until) {
  const [m] = await sql`
    SELECT COUNT(*)::int AS filas, md5(string_agg((to_jsonb(mp) - 'participants_json' - 'end_context')::text, '|' ORDER BY match_id, participant_id)) AS huella
    FROM match_participants mp WHERE created_at <= ${until}`
  const [s] = await sql`
    SELECT COUNT(*)::int AS filas, md5(string_agg(to_jsonb(rs)::text, '|' ORDER BY participant_id, snapshot_date)) AS huella
    FROM rank_snapshots rs WHERE snapshot_date < (now() AT TIME ZONE 'America/Santiago')::date - 1`
  return JSON.stringify({ m, s })
}

async function run() {
  if (!rest.includes("--confirm")) fail("Agrega --confirm para escribir en revision-real.")
  const i = rest.indexOf("--max")
  const maxMatches = i >= 0 ? Number(rest[i + 1]) : 25
  if (!Number.isInteger(maxMatches) || maxMatches < 1 || maxMatches > 200) fail("--max debe estar entre 1 y 200.")
  process.env.RIOT_API_KEY ||= readEnv(".env.local").RIOT_API_KEY ?? ""
  if (!process.env.RIOT_API_KEY) fail("Falta RIOT_API_KEY.")
  const { createJobRiotClient } = await load("src/lib/ingest/riotClient.ts")
  const { createRiotBudgetReserver } = await load("src/lib/ingest/riotBudget.ts")
  const windows = [{ max: 5, windowMs: 1000 }, { max: 40, windowMs: 120_000 }]
  const riot = createJobRiotClient(Date.now() + 9 * 60_000, { rateLimits: windows, reserve: createRiotBudgetReserver(windows, { allowLocalFallback: false }) })
  const [{ now: until }] = await sql`SELECT now()::text AS now`
  const before = await fingerprint(until)
  const report = await runStatsBackfill({ riot, maxMatches })
  const { requests, retries429, budgetWaits = 0 } = riot.stats()
  console.log("[recuperacion]", JSON.stringify({ ...report, riot: { requests, retries429, budgetWaits } }, null, 2))
  console.log(`[recuperacion] resto de los datos sin cambios: ${(await fingerprint(until)) === before ? "sí" : "NO — revisar"}`)
}

async function evaluate() {
  const { toMatchSummary, toScorePlayer } = await load("src/lib/matchHistory.ts")
  const { evaluateMatch } = await load("src/lib/soloScore.ts")
  const rows = await sql`SELECT mp.*, p.alias FROM match_participants mp JOIN participants p ON p.id = mp.participant_id ORDER BY game_start_timestamp DESC, match_id DESC`
  const table = (groups) => Object.fromEntries([...groups].sort().map(([k, v]) => {
    const s = v.filter((x) => x.score !== null).map((x) => x.score).sort((a, b) => a - b)
    const q = (f) => (s.length ? +s[Math.round((s.length - 1) * f)].toFixed(1) : null)
    return [k, { n: v.length, evaluadas: s.length, min: q(0), p25: q(0.25), mediana: q(0.5), p75: q(0.75), max: q(1), rojo: s.filter((x) => x < 4.95).length, verde: s.filter((x) => x >= 6.95).length }]
  }))
  const add = (map, key, v) => map.set(key, [...(map.get(key) ?? []), v])

  const byRole = new Map(), metrics = new Map(), byAliasRole = new Map(), states = {}, seen = new Set()
  const samples = []
  for (const r of rows) {
    const p = toMatchSummary(r).performance
    states[p.status] = (states[p.status] ?? 0) + 1
    if (p.status !== "remake") add(byAliasRole, `${r.alias} · ${p.role ?? "sin rol"}`, p)
    samples.push({ jugador: r.alias, partida: r.match_id, campeón: r.champion_name, rol: p.role, res: r.win ? "V" : "D", KDA: `${r.kills}/${r.deaths}/${r.assists}`, nota: p.score?.toFixed(1) ?? p.status, pos: p.position, dist: p.distinctions[0] ?? "" })
    if (seen.has(r.match_id)) continue
    seen.add(r.match_id)
    for (const x of evaluateMatch(r.participants_json.map(toScorePlayer), r.game_duration, null)) {
      if (x.status === "remake") continue
      add(byRole, x.role ?? "sin rol", x)
      for (const m of x.metrics) if (m.score !== null) add(metrics, `${x.role} ${m.metric}`, m)
    }
  }
  console.log("Estado de las filas de participantes:", states)
  console.log("\nTodos los jugadores, por rol"); console.table(table(byRole))
  console.log("\nPuntos por métrica y rol"); console.table(table(metrics))
  console.log("\nParticipantes, por rol"); console.table(table(byAliasRole))
  const perPlayer = {}
  console.log("\nMuestra (5 últimas por participante)"); console.table(samples.filter((s) => (perPlayer[s.jugador] = (perPlayer[s.jugador] ?? 0) + 1) <= 5))
}

await { status, run, evaluate }[action]()
