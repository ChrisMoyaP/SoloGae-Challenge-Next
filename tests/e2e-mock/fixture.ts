import { test as base, expect, type Page } from "@playwright/test"
import { mkdirSync } from "node:fs"
import path from "node:path"

/**
 * Fixture del modo simulación: sin mocks de /api (responde el servidor de simulación),
 * bloqueo de hosts externos salvo CDNs públicos de imágenes y fuentes, registro de errores y
 * capturas en evidencias/capturas/RF-89/<proyecto>/.
 */
const ALLOWED_EXTERNAL_HOSTS = ["ddragon.leagueoflegends.com", "raw.communitydragon.org", "fonts.gstatic.com", "fonts.googleapis.com"]

export interface MockErrorLog {
  pageErrors: string[]
  serverErrors: string[]
  blockedExternal: string[]
}

type Fixtures = {
  errorLog: MockErrorLog
  evidence: (name: string) => Promise<void>
  sim: {
    reset: () => Promise<void>
    scenario: (id: string) => Promise<void>
    state: (body: Record<string, unknown>) => Promise<void>
    admin: (body: Record<string, unknown>) => Promise<Response | void>
    /** RF-C6-14: cierre simulado (capture, confirm, approve, reset). */
    closure: (action: string) => Promise<void>
    /** Ciclo 7: operación simulada (run, fault, budget, holdLease, expireLease, freezePool, baseline*, reset). */
    ops: (body: Record<string, unknown>) => Promise<void>
  }
}

async function post(page: Page, url: string, data: unknown) {
  const res = await page.request.post(url, { data })
  expect(res.status(), `${url} → ${await res.text()}`).toBe(200)
}

export const test = base.extend<Fixtures>({
  errorLog: async ({ page }, provide, testInfo) => {
    const log: MockErrorLog = { pageErrors: [], serverErrors: [], blockedExternal: [] }
    page.on("pageerror", (err) => log.pageErrors.push(err.message))
    page.on("response", (res) => {
      if (res.status() >= 500) log.serverErrors.push(`${res.status()} ${res.url()}`)
    })
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url())
      if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return route.continue()
      if (ALLOWED_EXTERNAL_HOSTS.includes(url.hostname)) return route.continue()
      log.blockedExternal.push(url.hostname)
      return route.abort("blockedbyclient")
    })
    await provide(log)
    await testInfo.attach("registro-errores", { body: JSON.stringify(log, null, 2), contentType: "application/json" })
  },
  evidence: async ({ page }, provide, testInfo) => {
    await provide(async (name: string) => {
      // Carpeta según el requerimiento del describe ("REQ-RF-75 …" → RF-75); por defecto RF-89.
      const rf = /REQ-(RF-(?:C\d+-)?\d+)/.exec(testInfo.titlePath.join(" "))?.[1] ?? "RF-89"
      const dir = path.join("evidencias", "capturas", rf, testInfo.project.name)
      mkdirSync(dir, { recursive: true })
      await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true })
    })
  },
  sim: async ({ page }, provide) => {
    await provide({
      reset: () => post(page, "/api/mock/reset", {}),
      scenario: (id) => post(page, "/api/mock/scenario", { id }),
      state: (body) => post(page, "/api/mock/state", body),
      admin: (body) => post(page, "/api/mock/admin", body),
      closure: (action) => post(page, "/api/mock/closure", { action }),
      ops: (body) => post(page, "/api/mock/ops", body),
    })
  },
})

export { expect }

/** Navega y espera a que la página termine de cargar sus datos (sin spinners de React Query). */
export async function open(page: Page, url: string) {
  await page.goto(url, { waitUntil: "domcontentloaded" })
  await page.waitForLoadState("networkidle", { timeout: 60_000 }).catch(() => {})
}
