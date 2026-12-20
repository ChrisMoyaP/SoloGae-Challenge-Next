#!/usr/bin/env node
/**
 * RF-84/88 — `pnpm dev:mock`: inicia SoloGae con datos FICTICIOS (mocks/data), sin base de
 * datos, sin Riot y sin Twitch.
 *
 * Aislamiento (sin modificar ningún archivo .env*):
 *  - De los archivos .env* solo se leen los NOMBRES de las variables (nunca se imprimen valores).
 *    Cada una se define vacía en el proceso hijo, salvo las de esta lista, que reciben valores
 *    inertes. Next.js no sobrescribe variables ya definidas, así que ninguna credencial real llega
 *    al servidor de simulación.
 *  - DATABASE_URL apunta a un host `.invalid` (no resuelve). Además la capa de datos se sustituye
 *    por el emulador en memoria y el `fetch` del servidor bloquea cualquier host externo.
 *  - Compila en `.next-mock/` (no comparte caché con `pnpm dev` ni con los builds).
 */
import { spawn, spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import net from "node:net"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const dataDir = path.join(root, "mocks", "data")
const ENV_FILES = [".env", ".env.local", ".env.development", ".env.development.local"]
const PREFERRED_PORT = Number(process.env.MOCK_PORT ?? 3101)

/** Valores inertes: no son credenciales de ningún servicio real. */
export const INERT_ENV = {
  SOLOGAE_MOCK: "1",
  NEXT_PUBLIC_SOLOGAE_MOCK: "1",
  DATABASE_URL: "postgresql://simulacion:inerte@base-de-datos-bloqueada.invalid/sologae?sslmode=disable",
  E2E_DATABASE_URL: "",
  RIOT_API_KEY: "RGAPI-simulacion-inerte-00000000-0000",
  TWITCH_CLIENT_ID: "simulacion-inerte-client-id",
  TWITCH_CLIENT_SECRET: "simulacion-inerte-client-secret",
  // Ciclo 8: Kick y YouTube simulados (el interceptor responde; nunca se llama a los servicios reales).
  KICK_CLIENT_ID: "simulacion-inerte-kick-id",
  KICK_CLIENT_SECRET: "simulacion-inerte-kick-secret",
  YOUTUBE_API_KEY: "simulacion-inerte-youtube-key",
  SNAPSHOT_SECRET: "simulacion-inerte-snapshot-secret-no-usar",
  CRON_SECRET: "simulacion-inerte-cron-secret-no-usar-0000",
  ADMIN_IMPORT_SECRET: "simulacion-local-clave-de-prueba-inerte",
  // Ciclo 7: secretos del planificador y del procedimiento administrativo (inertes, >= 32 caracteres,
  // distintos entre sí). /api/jobs y /api/admin/* responden 403 en simulación de todos modos.
  SCHEDULER_SECRET: "simulacion-inerte-scheduler-secret-no-usar",
  ADMIN_CLOSURE_SECRET: "simulacion-inerte-closure-secret-no-usar-00",
  ALERT_EMAIL_TO: "",
  RESEND_API_KEY: "",
  NEXT_PUBLIC_TWITCH_PARENT_DOMAINS: "",
  NEXT_TELEMETRY_DISABLED: "1",
}

/** Nombres de variables definidas en un archivo .env (sin leer ni devolver valores). */
export function envKeyNames(contents) {
  const keys = []
  for (const line of contents.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)
    if (m) keys.push(m[1])
  }
  return keys
}

export function buildMockEnv(baseEnv, fileKeys, event) {
  const env = { ...baseEnv }
  for (const key of fileKeys) env[key] = ""
  // Variables que podrían habilitar integraciones reales o cambiar el modo de ejecución.
  for (const key of ["NODE_ENV", "VERCEL", "VERCEL_ENV", "VERCEL_URL", "NEXT_RUNTIME"]) delete env[key]
  for (const key of Object.keys(env)) {
    if (/^(PG|NEON_|POSTGRES_)/.test(key)) env[key] = ""
  }
  Object.assign(env, INERT_ENV, {
    NEXT_PUBLIC_EVENT_NAME: event.name,
    NEXT_PUBLIC_EVENT_START: event.start,
    NEXT_PUBLIC_EVENT_END: event.end,
  })
  return env
}

function freePort(port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once("error", () => resolve(false))
    server.once("listening", () => server.close(() => resolve(true)))
    server.listen(port, "127.0.0.1")
  })
}

async function pickPort() {
  for (let p = PREFERRED_PORT; p < PREFERRED_PORT + 20; p++) if (await freePort(p)) return p
  throw new Error(`No hay puertos libres entre ${PREFERRED_PORT} y ${PREFERRED_PORT + 19}.`)
}

async function main() {
  if (!existsSync(path.join(dataDir, "matches.json"))) {
    console.log("[dev:mock] No existen los datos ficticios: generándolos (pnpm mock:generate)…")
    const gen = spawnSync(process.execPath, [path.join(root, "mocks", "generate.ts")], { stdio: "inherit", cwd: root })
    if (gen.status !== 0) process.exit(gen.status ?? 1)
  }
  const event = JSON.parse(readFileSync(path.join(dataDir, "event.json"), "utf8"))
  const fileKeys = ENV_FILES.filter((f) => existsSync(path.join(root, f))).flatMap((f) => envKeyNames(readFileSync(path.join(root, f), "utf8")))
  const env = buildMockEnv(process.env, fileKeys, event)
  const port = await pickPort()

  console.log("")
  console.log("  ┌───────────────────────────────────────────────────────────┐")
  console.log("  │  SoloGae · MODO SIMULACIÓN (datos ficticios)               │")
  console.log(`  │  URL:    http://localhost:${port}`.padEnd(62) + "│")
  console.log(`  │  Evento: ${event.start.slice(0, 10)} → ${event.end.slice(0, 10)} (${event.days} días)`.padEnd(62) + "│")
  console.log("  │  Sin base de datos, Riot ni Twitch. Ctrl+C para detener.   │")
  console.log("  └───────────────────────────────────────────────────────────┘")
  console.log(`  Variables de .env* neutralizadas: ${new Set(fileKeys).size} (solo nombres; los valores no se usan).`)
  console.log("")

  // Binario de Next del proyecto, ejecutado con el mismo Node (sin shell).
  const nextBin = createRequire(path.join(root, "package.json")).resolve("next/dist/bin/next")
  const child = spawn(process.execPath, [nextBin, "dev", "-p", String(port)], { cwd: root, env, stdio: "inherit" })
  const stop = () => {
    if (!child.killed) child.kill("SIGINT")
  }
  process.on("SIGINT", stop)
  process.on("SIGTERM", stop)
  child.on("exit", (code) => process.exit(code ?? 0))
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main().catch((err) => {
    console.error(`[dev:mock] ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  })
}
