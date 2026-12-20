import { test as base, expect, type Page, type TestInfo } from "@playwright/test"
import { mkdirSync } from "node:fs"
import path from "node:path"
import { DEFAULT_API_MOCKS } from "./mock-data"

/**
 * Fixture base de SoloGae para E2E. Úsalo SIEMPRE en lugar de "@playwright/test":
 *
 *   import { test, expect } from "../fixtures/test"
 *
 * Proporciona automáticamente:
 * - Mocks de /api/* (DEFAULT_API_MOCKS + overrides por test con `mockApi`).
 *   Una ruta /api sin mock responde 501 y queda registrada en `unmockedApiCalls`.
 * - Bloqueo de tráfico externo salvo CDNs públicos de imágenes/fuentes (sin credenciales).
 * - Registro de errores de consola, errores de página y respuestas HTTP >= 500,
 *   adjuntados al reporte (evidencias/playwright-report).
 * - `evidence(nombre)`: captura de pantalla completa en evidencias/capturas/<REQ>/<proyecto>/.
 */

const ALLOWED_EXTERNAL_HOSTS = [
  "ddragon.leagueoflegends.com",
  "raw.communitydragon.org",
  "static-cdn.jtvnw.net",
  "fonts.gstatic.com",
  "fonts.googleapis.com",
]

export type ErrorLog = {
  consoleErrors: string[]
  pageErrors: string[]
  serverErrors: string[]
  unmockedApiCalls: string[]
  blockedExternal: string[]
}

type Fixtures = {
  apiMocks: Record<string, unknown>
  errorLog: ErrorLog
  mockApi: (pathname: string, body: unknown, status?: number) => void
  evidence: (name: string) => Promise<string>
}

/** Extrae el ID de requerimiento del título (p. ej. "REQ-003 ...") para agrupar evidencias. */
function requirementId(testInfo: TestInfo): string {
  // "REQ-003" → "REQ-003"; "REQ-RF-09" → "RF-09" (el primero que aparezca en el título).
  // Ciclo 6: también "REQ-RF-C6-14" → "RF-C6-14".
  const match = testInfo.titlePath.join(" ").match(/\bREQ-(RF-(?:C\d+-|MS-)?\d+|\d{3,})\b/)
  if (!match) return "infra"
  return match[1].startsWith("RF-") ? match[1] : match[0]
}

function slug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
}

type ErrorMock = { __status: number; body: unknown }

function isErrorMock(value: unknown): value is ErrorMock {
  return !!value && typeof value === "object" && "__status" in value
}

async function installNetworkMocks(page: Page, mocks: Record<string, unknown>, log: ErrorLog) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    const isLocal = url.hostname === "127.0.0.1" || url.hostname === "localhost"

    if (isLocal && url.pathname.startsWith("/api/")) {
      const override = mocks[url.pathname]
      if (override === undefined) {
        log.unmockedApiCalls.push(`${route.request().method()} ${url.pathname}`)
        return route.fulfill({ status: 501, contentType: "application/json", body: JSON.stringify({ error: "Sin mock E2E" }) })
      }
      const { status, body } = isErrorMock(override) ? { status: override.__status, body: override.body } : { status: 200, body: override }
      return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
    }

    if (isLocal || url.protocol === "data:" || url.protocol === "blob:") return route.continue()
    if (ALLOWED_EXTERNAL_HOSTS.includes(url.hostname) && route.request().method() === "GET") return route.continue()

    log.blockedExternal.push(`${route.request().method()} ${url.origin}${url.pathname}`)
    return route.abort("blockedbyclient")
  })
}

export const test = base.extend<Fixtures>({
  apiMocks: async ({}, provide) => {
    await provide({ ...DEFAULT_API_MOCKS })
  },

  errorLog: async ({}, provide) => {
    await provide({ consoleErrors: [], pageErrors: [], serverErrors: [], unmockedApiCalls: [], blockedExternal: [] })
  },

  mockApi: async ({ apiMocks }, provide) => {
    await provide((pathname, body, status = 200) => {
      apiMocks[pathname] = status === 200 ? body : { __status: status, body }
    })
  },

  page: async ({ page, apiMocks, errorLog }, provide, testInfo) => {
    page.on("console", (msg) => {
      if (msg.type() === "error") errorLog.consoleErrors.push(msg.text())
    })
    page.on("pageerror", (err) => errorLog.pageErrors.push(`${err.name}: ${err.message}`))
    page.on("response", (res) => {
      if (res.status() >= 500 && !res.url().includes("/api/")) errorLog.serverErrors.push(`${res.status()} ${res.url()}`)
    })
    await installNetworkMocks(page, apiMocks, errorLog)

    await provide(page)

    await testInfo.attach("registro-errores.json", {
      body: JSON.stringify(errorLog, null, 2),
      contentType: "application/json",
    })
  },

  evidence: async ({ page }, provide, testInfo) => {
    await provide(async (name: string) => {
      const root = testInfo.config.configFile ? path.dirname(testInfo.config.configFile) : process.cwd()
      const dir = path.join(root, "evidencias", "capturas", requirementId(testInfo), testInfo.project.name)
      mkdirSync(dir, { recursive: true })
      const file = path.join(dir, `${slug(name)}.png`)
      await page.screenshot({ path: file, fullPage: true, animations: "disabled" })
      await testInfo.attach(name, { path: file, contentType: "image/png" })
      return file
    })
  },
})

/** Errores de consola que no indican fallos de la app (ruido del modo dev / recursos externos). */
const IGNORED_CONSOLE = [
  /Download the React DevTools/i,
  /net::ERR_BLOCKED_BY_CLIENT/i,
  /Failed to load resource/i,
  /\[Fast Refresh\]/i,
  /\[HMR\]/i,
]

/** Errores relevantes: excepciones de página, errores 5xx de páginas y errores de consola no ignorados. */
export function relevantErrors(log: ErrorLog): string[] {
  return [
    ...log.pageErrors,
    ...log.serverErrors,
    ...log.consoleErrors.filter((m) => !IGNORED_CONSOLE.some((re) => re.test(m))),
  ]
}

export { expect }
