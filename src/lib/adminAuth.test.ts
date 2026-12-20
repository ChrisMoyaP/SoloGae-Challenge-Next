import { describe, it, expect, vi, afterEach } from "vitest"
import { NextRequest } from "next/server"
import { ADMIN_IMPORT_SECRET_MIN_LENGTH, getAdminClosureSecret, getAdminImportSecret, getSchedulerSecret, isBearerAuthorized, safeEqualSecret } from "./adminAuth"

const STRONG = "x".repeat(ADMIN_IMPORT_SECRET_MIN_LENGTH)

function req(auth?: string) {
  return new NextRequest("http://localhost/api/x", { headers: auth ? { authorization: auth } : {} })
}

describe("adminAuth (RF-62)", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it("compara secretos en tiempo constante y de forma exacta", () => {
    expect(safeEqualSecret("abc", "abc")).toBe(true)
    expect(safeEqualSecret("abc", "abd")).toBe(false)
    expect(safeEqualSecret("abc", "abcd")).toBe(false)
  })

  it("isBearerAuthorized falla cerrado y exige el esquema Bearer", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    expect(isBearerAuthorized(req("Bearer a"), [undefined, ""])).toBe(false)
    expect(isBearerAuthorized(req(), ["s"])).toBe(false)
    expect(isBearerAuthorized(req("s"), ["s"])).toBe(false)
    expect(isBearerAuthorized(req("Bearer "), ["s"])).toBe(false)
    expect(isBearerAuthorized(req("Bearer s"), ["s"])).toBe(true)
    expect(isBearerAuthorized(req("Bearer t"), ["s", "t"])).toBe(true)
  })

  it("el secreto de importación es exclusivo, fuerte y bloquea por defecto", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubEnv("ADMIN_IMPORT_SECRET", "")
    expect(getAdminImportSecret()).toBeUndefined()
    vi.stubEnv("ADMIN_IMPORT_SECRET", "corto")
    expect(getAdminImportSecret()).toBeUndefined()
    vi.stubEnv("ADMIN_IMPORT_SECRET", STRONG)
    vi.stubEnv("SNAPSHOT_SECRET", STRONG)
    expect(getAdminImportSecret()).toBeUndefined()
    vi.stubEnv("SNAPSHOT_SECRET", "otro-secreto")
    vi.stubEnv("CRON_SECRET", STRONG)
    expect(getAdminImportSecret()).toBeUndefined()
    vi.stubEnv("CRON_SECRET", "otro")
    expect(getAdminImportSecret()).toBe(STRONG)
  })

  it("RF-C6-14: el secreto del cierre es exclusivo, fuerte y bloquea por defecto", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubEnv("ADMIN_CLOSURE_SECRET", "")
    expect(getAdminClosureSecret()).toBeUndefined()
    vi.stubEnv("ADMIN_CLOSURE_SECRET", "corto")
    expect(getAdminClosureSecret()).toBeUndefined()
    const closure = "c".repeat(ADMIN_IMPORT_SECRET_MIN_LENGTH)
    vi.stubEnv("ADMIN_CLOSURE_SECRET", closure)
    for (const other of ["SNAPSHOT_SECRET", "CRON_SECRET", "ADMIN_IMPORT_SECRET"]) {
      vi.stubEnv(other, closure)
      expect(getAdminClosureSecret(), other).toBeUndefined()
      vi.stubEnv(other, "")
    }
    expect(getAdminClosureSecret()).toBe(closure)
  })

  it("RF-C7-02: SCHEDULER_SECRET es exclusivo, fuerte (>= 32) y falla cerrado", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.stubEnv("SCHEDULER_SECRET", "")
    expect(getSchedulerSecret()).toBeUndefined()
    vi.stubEnv("SCHEDULER_SECRET", "s".repeat(ADMIN_IMPORT_SECRET_MIN_LENGTH - 1))
    expect(getSchedulerSecret()).toBeUndefined()
    const scheduler = "s".repeat(ADMIN_IMPORT_SECRET_MIN_LENGTH)
    vi.stubEnv("SCHEDULER_SECRET", scheduler)
    for (const other of ["SNAPSHOT_SECRET", "CRON_SECRET", "ADMIN_IMPORT_SECRET", "ADMIN_CLOSURE_SECRET"]) {
      vi.stubEnv(other, scheduler)
      expect(getSchedulerSecret(), other).toBeUndefined()
      vi.stubEnv(other, "")
    }
    expect(getSchedulerSecret()).toBe(scheduler)
    expect(ADMIN_IMPORT_SECRET_MIN_LENGTH).toBeGreaterThanOrEqual(32)
  })
})
