import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import path from "node:path"
import { checkIsolatedTarget, parseNeonTarget, redactEndpoint } from "./neonTarget"
import { splitSqlStatements } from "../../scripts/testing-db/connection.mjs"
import { PLATFORM_IDS } from "@/constants/regions"

// Cadenas FICTICIAS (no son credenciales reales).
const PROD = "postgresql://user:pw@ep-cool-river-a1b2c3d4-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require"
const PROD_DIRECT_OTHER_CREDS = "postgresql://otro:otra@ep-cool-river-a1b2c3d4.sa-east-1.aws.neon.tech/neondb"
const TEST = "postgresql://user:pw@ep-quiet-lake-z9y8x7w6-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require"

describe("RF-64 identificación del destino Neon", () => {
  it("normaliza pooled/direct al mismo endpoint", () => {
    expect(parseNeonTarget(PROD)).toMatchObject({ endpointId: "ep-cool-river-a1b2c3d4", pooled: true, isNeonHost: true, database: "neondb" })
    expect(parseNeonTarget(PROD_DIRECT_OTHER_CREDS)).toMatchObject({ endpointId: "ep-cool-river-a1b2c3d4", pooled: false })
  })

  it("lee el endpoint de options=endpoint%3D… (clientes sin SNI)", () => {
    expect(parseNeonTarget("postgres://u:p@sa-east-1.aws.neon.tech/db?options=endpoint%3Dep-x-y-123")?.endpointId).toBe("ep-x-y-123")
  })

  it("rechaza formatos inválidos", () => {
    expect(parseNeonTarget("no es una url")).toBeNull()
    expect(parseNeonTarget("https://ep-a-b-1.neon.tech/db")).toBeNull()
  })

  it("aísla solo si el endpoint difiere de producción (credenciales distintas no bastan)", () => {
    expect(checkIsolatedTarget(TEST, PROD).ok).toBe(true)
    expect(checkIsolatedTarget(PROD_DIRECT_OTHER_CREDS, PROD).ok).toBe(false) // mismo destino
    expect(checkIsolatedTarget(PROD, PROD).ok).toBe(false)
  })

  it("falla cerrado sin URL de pruebas, sin URL de producción o con host no Neon", () => {
    expect(checkIsolatedTarget(undefined, PROD).ok).toBe(false)
    expect(checkIsolatedTarget(TEST, undefined).ok).toBe(false)
    expect(checkIsolatedTarget("postgresql://u:p@localhost/db", PROD).ok).toBe(false)
  })

  it("nunca muestra el endpoint completo ni credenciales en los motivos", () => {
    const r = checkIsolatedTarget(TEST, PROD)
    expect(JSON.stringify(r)).not.toMatch(/pw|user|ep-quiet|ep-cool/)
    expect(redactEndpoint("ep-quiet-lake-z9y8x7w6")).toBe("ep-…-x7w6")
  })
})

describe("migraciones SQL", () => {
  const read = (f: string) => readFileSync(path.resolve(__dirname, "../../scripts/sql", f), "utf8")

  it("divide sentencias respetando bloques $$ y comentarios", () => {
    const stmts = splitSqlStatements(read("2026-12-rf02-participants-region.sql"))
    expect(stmts).toHaveLength(3)
    expect(stmts[1]).toMatch(/^DO \$\$/)
    expect(stmts[1]).toContain("END IF;")
  })

  it("la restricción de región coincide con PLATFORM_IDS", () => {
    const list = /CHECK \(region IN \(([^)]+)\)\)/.exec(read("2026-12-rf02-participants-region.sql"))?.[1] ?? ""
    expect(list.split(",").map((s) => s.trim().replace(/'/g, ""))).toEqual([...PLATFORM_IDS])
  })

  it("las migraciones son idempotentes y no destructivas", () => {
    for (const f of ["2026-12-rf02-participants-region.sql", "2026-12-rf71-participant-status.sql", "2026-12-rf64-indexes.sql"]) {
      for (const stmt of splitSqlStatements(read(f))) {
        expect(stmt.toUpperCase()).not.toMatch(/\bDROP\b|\bDELETE\b|\bTRUNCATE\b|\bUPDATE\s+\w+\s+SET\b/)
        expect(stmt.toUpperCase()).toMatch(/IF NOT EXISTS|VALIDATE CONSTRAINT|^DO \$\$/)
      }
    }
  })
})
