import { describe, expect, it } from "vitest"
import { buildMockEnv, envKeyNames, INERT_ENV } from "./dev-mock.mjs"

const event = { name: "Sim", start: "2027-01-15T00:00:00-03:00", end: "2027-02-16T00:00:00-03:00" }

/** RF-84/88 — El arranque de la simulación neutraliza las variables reales sin leer sus valores. */
describe("dev:mock entorno", () => {
  it("extrae solo nombres de variables de un .env", () => {
    expect(envKeyNames("A=1\n# B=2\nexport C = x\n  D=\nnot a var\n")).toEqual(["A", "C", "D"])
  })

  it("vacía las variables de los .env y usa valores inertes para las conocidas", () => {
    const env = buildMockEnv(
      { PATH: "/bin", DATABASE_URL: "postgres://real", NODE_ENV: "production", VERCEL: "1", PGPASSWORD: "x" },
      ["DATABASE_URL", "SOME_TOKEN", "RIOT_API_KEY"],
      event,
    )
    expect(env.SOME_TOKEN).toBe("")
    expect(env.PGPASSWORD).toBe("")
    expect(env.DATABASE_URL).toMatch(/\.invalid\//)
    expect(env.RIOT_API_KEY).toBe(INERT_ENV.RIOT_API_KEY)
    expect(env.NODE_ENV).toBeUndefined()
    expect(env.VERCEL).toBeUndefined()
    expect(env.SOLOGAE_MOCK).toBe("1")
    expect(env.NEXT_PUBLIC_EVENT_START).toBe(event.start)
    expect(env.PATH).toBe("/bin")
  })

  it("el secreto inerte del importador cumple el largo mínimo y difiere de los otros", () => {
    expect(INERT_ENV.ADMIN_IMPORT_SECRET.length).toBeGreaterThanOrEqual(32)
    expect(INERT_ENV.ADMIN_IMPORT_SECRET).not.toBe(INERT_ENV.CRON_SECRET)
    expect(INERT_ENV.ADMIN_IMPORT_SECRET).not.toBe(INERT_ENV.SNAPSHOT_SECRET)
    // Ciclo 7: secretos inertes válidos (>= 32 y distintos); sin correo de alertas en simulación.
    const secrets = [INERT_ENV.SCHEDULER_SECRET, INERT_ENV.ADMIN_CLOSURE_SECRET, INERT_ENV.ADMIN_IMPORT_SECRET, INERT_ENV.SNAPSHOT_SECRET, INERT_ENV.CRON_SECRET]
    expect(new Set(secrets).size).toBe(secrets.length)
    expect(INERT_ENV.SCHEDULER_SECRET.length).toBeGreaterThanOrEqual(32)
    expect(INERT_ENV.ADMIN_CLOSURE_SECRET.length).toBeGreaterThanOrEqual(32)
    expect(INERT_ENV.RESEND_API_KEY).toBe("")
    expect("NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS" in INERT_ENV).toBe(false)
  })
})
