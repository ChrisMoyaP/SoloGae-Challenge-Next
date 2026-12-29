import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

/**
 * RF-78 — /api/setup y scripts/sql describen el mismo esquema, en un orden aplicable y sin
 * operaciones destructivas. Análisis estático: no se conecta a ninguna base.
 */
const ROOT = process.cwd()
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8")
const stripComments = (s: string) => s.replace(/--[^\n]*/g, "")
const norm = (s: string) => s.replace(/\s+/g, " ").trim()

const applier = read("scripts/testing-db/apply-migrations.mjs")
const MIGRATIONS = [...applier.matchAll(/"(scripts\/sql\/[^"]+\.sql)"/g)].map((m) => m[1])
const migrationsSql = MIGRATIONS.map((f) => stripComments(read(f))).join("\n")
const setupSql = [...read("app/api/setup/route.ts").matchAll(/sql`([^`]*)`/g)].map((m) => m[1]).join("\n")

interface Schema {
  tables: Map<string, string[]>
  columns: Set<string>
  indexes: Set<string>
}

function schemaOf(text: string): Schema {
  const tables = new Map<string, string[]>()
  for (const m of text.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\s*\)\s*;?\s*(?:\n|$)/g)) {
    const cols = m[2]
      .split("\n")
      .map((l) => norm(l).replace(/,$/, ""))
      .filter((l) => l && !/^(UNIQUE|CHECK|PRIMARY KEY)\b/.test(l))
    tables.set(m[1], cols)
  }
  const columns = new Set([...text.matchAll(/ALTER TABLE (\w+) ADD COLUMN IF NOT EXISTS (\w+) ([^;`\n]+)/g)].map((m) => `${m[1]}.${m[2]} ${norm(m[3]).replace(/;$/, "")}`))
  const indexes = new Set([...text.matchAll(/CREATE (UNIQUE )?INDEX IF NOT EXISTS (\w+)\s+ON (\w+) \(([^;`]+?)\)\s*;?/g)].map((m) => `${m[1] ?? ""}${m[2]} ON ${m[3]} (${norm(m[4])})`))
  return { tables, columns, indexes }
}

describe("RF-78 esquema de /api/setup = migraciones", () => {
  const setup = schemaOf(setupSql)
  const migr = schemaOf(migrationsSql)

  it("mismas tablas con las mismas columnas", () => {
    expect([...setup.tables.keys()].sort()).toEqual([...migr.tables.keys()].sort())
    for (const [t, cols] of setup.tables) expect(cols, t).toEqual(migr.tables.get(t))
    // Ciclo 6: + tournament_closures, tournament_final_standings y tournament_results.
    // Ciclo 7: + scheduled_job_leases, scheduled_job_runs, scheduled_job_alerts, rank_snapshot_captures,
    //           tournament_baselines y tournament_pool.
    expect(setup.tables.size).toBe(17) // ciclo 9: participant_live_status y riot_request_budget
  })

  it("mismas columnas agregadas e índices", () => {
    expect([...setup.columns].sort()).toEqual([...migr.columns].sort())
    expect([...setup.indexes].sort()).toEqual([...migr.indexes].sort())
  })

  it("orden aplicable: cada tabla se crea antes de que otra migración la modifique o referencie", () => {
    const created = new Set<string>()
    for (const f of MIGRATIONS) {
      const text = stripComments(read(f))
      const own = new Set([...text.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map((m) => m[1]))
      const used = [
        ...text.matchAll(/ALTER TABLE (\w+)/g),
        ...text.matchAll(/REFERENCES (\w+)\(/g),
        ...text.matchAll(/INDEX IF NOT EXISTS \w+\s+ON (\w+)/g),
      ].map((m) => m[1])
      for (const t of used) expect(created.has(t) || own.has(t), `${f} usa ${t} antes de crearla`).toBe(true)
      for (const t of own) created.add(t)
    }
    expect(MIGRATIONS[0]).toBe("scripts/sql/2026-12-rf78-baseline.sql")
  })

  it("todas las migraciones del directorio están en la lista (salvo el reinicio manual) y ninguna es destructiva", () => {
    const listed = new Set(MIGRATIONS)
    const dir = readFileSync(path.join(ROOT, "docs/MIGRACIONES.md"), "utf8")
    for (const f of MIGRATIONS) {
      expect(dir, `docs/MIGRACIONES.md menciona ${f}`).toContain(path.basename(f))
      const text = stripComments(read(f))
      expect(text, f).not.toMatch(/\b(DROP|TRUNCATE|DELETE\s+FROM|UPDATE\s+\w+\s+SET)\b/i)
      expect(text, f).not.toMatch(/CREATE TABLE (?!IF NOT EXISTS)/)
    }
    expect(listed.has("scripts/sql/reset-sologae2.sql")).toBe(false)
    expect(stripComments(setupSql)).not.toMatch(/\b(DROP|TRUNCATE|DELETE\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET)\b/i)
  })
})
