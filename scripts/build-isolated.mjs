// Build de verificación con variables INERTES (RF-60/RF-65): nunca usa credenciales ni la
// base de producción. Las variables definidas aquí prevalecen sobre .env.local en Next.js.
// Uso: node scripts/build-isolated.mjs
import { spawnSync } from "node:child_process"

const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: "1",
  DATABASE_URL: "postgresql://build_blocked:build_blocked@sologae-build-blocked.invalid/sologae_build",
  RIOT_API_KEY: "RGAPI-build-inert-key",
  TWITCH_CLIENT_ID: "build-inert-client-id",
  TWITCH_CLIENT_SECRET: "build-inert-client-secret",
  KICK_CLIENT_ID: "build-inert-kick-id",
  KICK_CLIENT_SECRET: "build-inert-kick-secret",
  YOUTUBE_API_KEY: "build-inert-youtube-key",
  SNAPSHOT_SECRET: "build-inert-snapshot-secret",
  CRON_SECRET: "build-inert-cron-secret",
  ADMIN_IMPORT_SECRET: "build-inert-admin-secret",
  // RF-104: el formulario de contacto nunca envía correos desde un build de verificación.
  CONTACT_ENABLED: "false",
  CONTACT_TO_EMAIL: "",
  CONTACT_FROM_EMAIL: "",
  RESEND_API_KEY: "",
  // Ciclo 7: sin planificador ni alertas reales en un build de verificación.
  SCHEDULER_SECRET: "",
  ALERT_EMAIL_TO: "",
  NEXT_PUBLIC_EVENT_NAME: "SoloGae Build",
  NEXT_PUBLIC_EVENT_START: "2026-11-23T00:00:00-03:00",
  NEXT_PUBLIC_EVENT_END: "2026-12-01T00:00:00-03:00",
}
delete env.E2E_DATABASE_URL
const res = spawnSync("pnpm", ["exec", "next", "build"], { env, stdio: "inherit", shell: process.platform === "win32" })
process.exit(res.status ?? 1)
