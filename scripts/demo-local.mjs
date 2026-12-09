#!/usr/bin/env node
/**
 * RF-101 — DEMO local (build de producción con DEMO_MODE=true), sin tocar archivos .env*.
 *
 *   pnpm demo:build   → compila en .next-demo/ (no pisa .next ni .next-mock)
 *   pnpm demo:start   → sirve la DEMO en http://localhost:3102
 *
 * Base de datos y Riot reciben valores INERTES (prevalecen sobre .env.local): aunque la DEMO ya no
 * los usa, así ninguna credencial real de Neon o Riot llega al proceso. Las credenciales de Twitch
 * de .env.local, si existen, se conservan: solo se usan para consultar el estado del canal flyypy.
 */
import { spawnSync } from "node:child_process"

const mode = process.argv[2]
if (mode !== "build" && mode !== "start") {
  console.error("Uso: node scripts/demo-local.mjs <build|start>")
  process.exit(2)
}

const env = {
  ...process.env,
  DEMO_MODE: "true",
  SOLOGAE_DEMO_DIST: ".next-demo",
  NEXT_TELEMETRY_DISABLED: "1",
  DATABASE_URL: "postgresql://demo_blocked:demo_blocked@sologae-demo-blocked.invalid/sologae_demo",
  E2E_DATABASE_URL: "",
  RIOT_API_KEY: "RGAPI-demo-inert-key",
  SNAPSHOT_SECRET: "demo-inert-snapshot-secret",
  CRON_SECRET: "demo-inert-cron-secret",
  ADMIN_IMPORT_SECRET: "demo-inert-admin-secret",
}
for (const key of Object.keys(env)) if (/^(PG|NEON_|POSTGRES_)/.test(key)) env[key] = ""
delete env.VERCEL
delete env.VERCEL_ENV

const args = mode === "build" ? ["exec", "next", "build"] : ["exec", "next", "start", "-p", process.env.DEMO_PORT ?? "3102"]
if (mode === "start") console.log(`\n  SoloGae · DEMO (datos de prueba) → http://localhost:${process.env.DEMO_PORT ?? "3102"}\n`)
const res = spawnSync("pnpm", args, { env, stdio: "inherit", shell: process.platform === "win32" })
process.exit(res.status ?? 1)
