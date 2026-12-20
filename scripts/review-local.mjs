#!/usr/bin/env node
/**
 * Ciclo 9 — Revisión LOCAL con datos reales (privada, no oficial).
 *
 *   node scripts/review-local.mjs verify     verifica el destino (rama Neon "revision-real" de sologae-testing)
 *   node scripts/review-local.mjs migrate    aplica las migraciones (idempotentes) en esa rama
 *   node scripts/review-local.mjs seed       registra las cuentas reales de prueba (valida su Riot ID en Riot)
 *   node scripts/review-local.mjs start      levanta el sitio en http://127.0.0.1:3121 (Riot real + esa rama)
 *   node scripts/review-local.mjs ingest     dispara la ingesta (con el sitio levantado)
 *   node scripts/review-local.mjs snapshot   dispara el snapshot (con el sitio levantado)
 *
 * Seguridad:
 *  - La cadena de la rama está en `.env.revision.local` (ignorado por git; nunca se imprime).
 *  - Antes de cualquier escritura se verifica con el compute que el endpoint NO es el de producción
 *    (scripts/testing-db/connection.mjs) y que la rama es exactamente REVIEW_BRANCH_ID (no la rama de
 *    las pruebas automatizadas).
 *  - DATABASE_URL de producción (.env.local) no se modifica: el proceso del sitio recibe la de la rama
 *    (las variables del proceso prevalecen sobre .env.local en Next.js).
 *  - Período de prueba LOCAL: desde 7 días antes del primer `start` hasta el 14-ene-2027 (nunca se cruza
 *    con el torneo oficial, que empieza el 15-ene-2027). No cambia la configuración oficial.
 */
import { randomBytes } from "node:crypto"
import { appendFileSync, existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { spawn, spawnSync } from "node:child_process"

const ROOT = path.resolve(import.meta.dirname, "..")
const REVIEW_FILE = path.join(ROOT, ".env.revision.local")
const PORT = Number(process.env.REVIEW_PORT ?? 3121)
const OFFICIAL_START = Date.parse("2027-01-15T00:00:00-03:00")
const REVIEW_END = "2027-01-14T00:00:00-03:00"
const ACCOUNTS = [
  { gameName: "Diego", tagLine: "LASa", alias: "Diego", region: "LA2", streamUrl: null },
  { gameName: "Meeex", tagLine: "LAS", alias: "Meeex", region: "LA2", streamUrl: null },
  { gameName: "Flyypy", tagLine: "6969", alias: "Flyypy", region: "LA2", streamUrl: "https://www.twitch.tv/flyypy" },
  { gameName: "Camión de Fletes", tagLine: "nya", alias: "Camión de Fletes", region: "LA2", streamUrl: null },
]

function readEnvFile(file) {
  const out = {}
  if (!existsSync(file)) return out
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
  return out
}
const review = () => readEnvFile(REVIEW_FILE)
const local = () => readEnvFile(path.join(ROOT, ".env.local"))

function fail(msg) {
  console.error(`[revision] ${msg}`)
  process.exit(1)
}

async function verifiedDb() {
  const r = review()
  if (!r.REVIEW_DATABASE_URL || !r.REVIEW_BRANCH_ID) fail("Falta .env.revision.local (REVIEW_DATABASE_URL y REVIEW_BRANCH_ID).")
  process.env.E2E_DATABASE_URL = r.REVIEW_DATABASE_URL
  const { connectVerifiedTestingDb } = await import("./testing-db/connection.mjs")
  const db = await connectVerifiedTestingDb() // endpoint ≠ producción, confirmado por el compute
  const [ids] = await db.sql`SELECT current_setting('neon.branch_id', true) AS branch`
  if (String(ids?.branch ?? "") !== r.REVIEW_BRANCH_ID) fail("La rama no es la de revisión (REVIEW_BRANCH_ID): no se escribe nada.")
  console.log(`[revision] destino verificado: endpoint ${db.endpoint}, rama de revisión …${r.REVIEW_BRANCH_ID.slice(-4)} (no producción, no la rama de pruebas automatizadas).`)
  return db
}

function ensureLocalSettings() {
  const r = review()
  const add = []
  if (!r.REVIEW_JOB_SECRET) add.push(`REVIEW_JOB_SECRET=${randomBytes(36).toString("base64url")}`)
  if (!r.REVIEW_EVENT_START) {
    const d = new Date(Date.now() - 7 * 86_400_000)
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(d) // AAAA-MM-DD
    add.push(`REVIEW_EVENT_START=${day}T00:00:00-03:00`)
  }
  if (add.length) appendFileSync(REVIEW_FILE, add.join("\n") + "\n")
  const s = review()
  if (Date.parse(s.REVIEW_EVENT_START) >= OFFICIAL_START) fail("El período de revisión no puede cruzarse con el torneo oficial.")
  return s
}

async function riotGet(url) {
  const key = process.env.RIOT_API_KEY || local().RIOT_API_KEY
  if (!key) fail("RIOT_API_KEY no está definida en .env.local.")
  const res = await fetch(url, { headers: { "X-Riot-Token": key } })
  return { status: res.status, body: res.ok ? await res.json() : null }
}

async function seed() {
  const { sql } = await verifiedDb()
  let requests = 0
  for (const a of ACCOUNTS) {
    const acc = await riotGet(`https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(a.gameName)}/${encodeURIComponent(a.tagLine)}`)
    requests++
    if (!acc.body?.puuid) { console.log(`[revision] ${a.gameName}#${a.tagLine}: Riot ID no encontrado (HTTP ${acc.status})`); continue }
    const shard = await riotGet(`https://americas.api.riotgames.com/riot/account/v1/region/by-game/lol/by-puuid/${acc.body.puuid}`)
    requests++
    const region = String(shard.body?.region ?? "la2").toUpperCase()
    const rows = await sql`
      INSERT INTO participants (game_name, tag_line, alias, active, region, puuid, stream_url)
      VALUES (${acc.body.gameName}, ${acc.body.tagLine}, ${a.alias}, true, ${region}, ${acc.body.puuid}, ${a.streamUrl})
      ON CONFLICT (game_name, tag_line) DO UPDATE SET puuid = EXCLUDED.puuid, region = EXCLUDED.region
      RETURNING (xmax = 0) AS inserted
    `
    console.log(`[revision] ${acc.body.gameName}#${acc.body.tagLine}: PUUID validado, servidor ${region}, ${rows[0]?.inserted ? "registrado" : "ya existía (PUUID actualizado)"}`)
  }
  console.log(`[revision] solicitudes a Riot: ${requests}`)
}

async function start() {
  await verifiedDb()
  const s = ensureLocalSettings()
  const env = {
    ...process.env,
    DATABASE_URL: s.REVIEW_DATABASE_URL,
    E2E_DATABASE_URL: "",
    SOLOGAE_REVIEW_DIST: ".next-review",
    NEXT_PUBLIC_SOLOGAE_REVIEW: "1",
    NEXT_PUBLIC_EVENT_NAME: "SoloGae · PRUEBA CON DATOS REALES (no oficial)",
    NEXT_PUBLIC_EVENT_START: s.REVIEW_EVENT_START,
    NEXT_PUBLIC_EVENT_END: REVIEW_END,
    SNAPSHOT_SECRET: s.REVIEW_JOB_SECRET,
    SCHEDULER_SECRET: s.REVIEW_JOB_SECRET,
    INGEST_MAX_NEW_MATCHES: "20",
    DEMO_MODE: "", SOLOGAE_MOCK: "", NEXT_PUBLIC_SOLOGAE_MOCK: "",
  }
  delete env.VERCEL
  console.log(`[revision] período local ${s.REVIEW_EVENT_START} → ${REVIEW_END}; sitio en http://127.0.0.1:${PORT}`)
  const child = spawn(process.platform === "win32" ? "pnpm.cmd" : "pnpm", ["exec", "next", "dev", "--port", String(PORT), "--hostname", "127.0.0.1"], { cwd: ROOT, env, stdio: "inherit", shell: process.platform === "win32" })
  child.on("exit", (code) => process.exit(code ?? 0))
}

async function trigger(job) {
  const s = review()
  if (!s.REVIEW_JOB_SECRET) fail("Primero ejecuta `start`.")
  const t0 = Date.now()
  const res = await fetch(`http://127.0.0.1:${PORT}/api/jobs/${job}`, {
    method: "POST", headers: { Authorization: `Bearer ${s.REVIEW_JOB_SECRET}`, "X-SoloGae-Source": "manual", "Content-Type": "application/json" }, body: "{}",
  })
  const body = await res.json().catch(() => null)
  const r = body?.report ?? {}
  console.log(JSON.stringify({ job, http: res.status, status: body?.status, ms: Date.now() - t0, riot: r.riot ?? null, live: r.live ?? null, matches: r.matches ?? null, participants: r.participants ? { ...r.participants, pending: r.participants.pending?.length ?? 0 } : null, reusedRanks: r.reusedRanks, saved: r.saved, errors: r.errors?.slice?.(0, 5) }, null, 1))
}

/**
 * `auto`: reproduce localmente el Worker (cada 2 min; snapshot a los :00 y :30 antes de la ingesta).
 * Solo contra el sitio local (127.0.0.1:3121) y la rama de revisión. Se detiene con Ctrl+C.
 */
async function auto() {
  const everyMs = 2 * 60_000
  console.log("[revision] ingesta automática cada 2 min (snapshot a los :00 y :30). Ctrl+C para detener.")
  for (;;) {
    const minute = new Date().getMinutes()
    try {
      if (minute % 30 < 2) await trigger("snapshot")
      await trigger("ingest")
    } catch (err) {
      console.warn(`[revision] ejecución fallida (${err instanceof Error ? err.message : "error"}); se reintenta en 2 min`)
    }
    await new Promise((r) => setTimeout(r, everyMs - (Date.now() % everyMs)))
  }
}

const cmd = process.argv[2]
if (cmd === "verify") await verifiedDb()
else if (cmd === "migrate") {
  const r = review()
  await verifiedDb()
  const res = spawnSync(process.execPath, [path.join(ROOT, "scripts/testing-db/apply-migrations.mjs")], { cwd: ROOT, env: { ...process.env, E2E_DATABASE_URL: r.REVIEW_DATABASE_URL }, stdio: "inherit" })
  process.exit(res.status ?? 1)
} else if (cmd === "seed") await seed()
else if (cmd === "start") await start()
else if (cmd === "ingest" || cmd === "snapshot") await trigger(cmd)
else if (cmd === "auto") await auto()
else fail("Uso: node scripts/review-local.mjs verify|migrate|seed|start|ingest|snapshot|auto")
