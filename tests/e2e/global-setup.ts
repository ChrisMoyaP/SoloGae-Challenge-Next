import { existsSync, mkdirSync, readFileSync } from "node:fs"
import path from "node:path"
import type { FullConfig } from "@playwright/test"

/**
 * Verificaciones de aislamiento antes de ejecutar la suite.
 * Nunca imprime valores de variables: solo indica qué verificación falló.
 */
function readLocalDatabaseUrl(root: string): string | undefined {
  const file = path.join(root, ".env.local")
  if (!existsSync(file)) return undefined
  const line = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .find((l) => /^\s*DATABASE_URL\s*=/.test(l))
  return line?.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "") || undefined
}

export default async function globalSetup(config: FullConfig) {
  const root = config.configFile ? path.dirname(config.configFile) : process.cwd()
  mkdirSync(path.join(root, "evidencias", "capturas"), { recursive: true })

  const server = Array.isArray(config.webServer) ? config.webServer[0] : config.webServer
  if (!server) throw new Error("[e2e] Falta webServer: la suite requiere un servidor de pruebas aislado.")
  if (server.reuseExistingServer) {
    throw new Error("[e2e] reuseExistingServer debe ser false: podría reutilizar un servidor conectado a producción.")
  }

  const serverDbUrl = server.env?.DATABASE_URL ?? ""
  const testDbUrl = process.env.E2E_DATABASE_URL

  if (!testDbUrl) {
    if (!serverDbUrl.includes(".invalid")) {
      throw new Error("[e2e] DATABASE_URL del servidor de pruebas no es el destino bloqueado (.invalid). Abortando.")
    }
    return
  }

  // Base de datos exclusiva de pruebas (opcional, para pruebas @db). Debe ser distinta de la local/producción.
  const localDbUrl = readLocalDatabaseUrl(root)
  if (!localDbUrl || localDbUrl === testDbUrl || serverDbUrl !== testDbUrl) {
    throw new Error(
      "[e2e] No se puede garantizar el aislamiento: E2E_DATABASE_URL debe ser una base exclusiva de pruebas, distinta de DATABASE_URL de .env.local. Abortando.",
    )
  }
}
