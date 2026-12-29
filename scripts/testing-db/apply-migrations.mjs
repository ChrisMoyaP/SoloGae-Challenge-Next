// RF-64 — Aplica las migraciones de scripts/sql SOLO en la rama Neon `testing` verificada.
// Uso: node scripts/testing-db/apply-migrations.mjs [archivo.sql ...]
// Sin argumentos aplica las migraciones idempotentes conocidas (en orden).
// No toca producción: connectVerifiedTestingDb() aborta si el destino no es testing.
import { readFileSync } from "node:fs"
import path from "node:path"
import { connectVerifiedTestingDb, PROJECT_ROOT, splitSqlStatements } from "./connection.mjs"

// Orden documentado en docs/MIGRACIONES.md (RF-78).
const DEFAULT_MIGRATIONS = [
  "scripts/sql/2026-12-rf78-baseline.sql",
  "scripts/sql/2026-12-rf02-participants-region.sql",
  "scripts/sql/2026-12-rf71-participant-status.sql",
  "scripts/sql/2026-12-rf64-indexes.sql",
  "scripts/sql/2026-12-rf75-participant-sync.sql",
  "scripts/sql/2026-12-c6-tournament-closure.sql",
  "scripts/sql/2027-01-c7-scheduled-jobs.sql",
  "scripts/sql/2027-01-c7-rank-captures.sql",
  "scripts/sql/2027-01-c7-baseline-pool.sql",
  "scripts/sql/2027-02-c8-stream-url.sql",
  "scripts/sql/2027-02-c9-participant-live.sql",
  "scripts/sql/2027-02-c9-riot-budget.sql",
  "scripts/sql/2027-02-c9-match-end-context.sql",
]

const files = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_MIGRATIONS
let db
try {
  db = await connectVerifiedTestingDb()
} catch (err) {
  console.log("[migrate] ABORTADO:", err instanceof Error ? err.message : "destino no verificado")
  process.exit(2)
}
console.log("[migrate] destino verificado:", db.endpoint, "| rama:", db.branch)
for (const rel of files) {
  const file = path.resolve(PROJECT_ROOT, rel)
  const statements = splitSqlStatements(readFileSync(file, "utf8"))
  console.log(`[migrate] ${rel}: ${statements.length} sentencias`)
  for (const stmt of statements) {
    await db.sql.query(stmt)
  }
  console.log(`[migrate] ${rel}: OK`)
}
