// RF-64 — Verifica que E2E_DATABASE_URL apunte a la rama Neon `testing` y NO a producción.
// Uso: node scripts/testing-db/verify-target.mjs   (Node >= 23.6: importa un módulo .ts)
// Nunca imprime la cadena de conexión, usuario ni contraseña. Solo lectura.
import { connectVerifiedTestingDb } from "./connection.mjs"

try {
  const { sql, endpoint, branch, reasons } = await connectVerifiedTestingDb()
  for (const r of reasons) console.log("[verify] OK:", r)
  console.log("[verify] endpoint confirmado por el compute:", endpoint, "| rama:", branch)
  const [info] = await sql`SELECT current_database() AS db, split_part(version(), ' ', 2) AS pg`
  const tables = await sql`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`
  const counts = {}
  for (const { table_name } of tables) {
    if (!/^[a-z_][a-z0-9_]*$/.test(table_name)) continue
    const [row] = await sql.query(`SELECT COUNT(*)::int AS n FROM "${table_name}"`)
    counts[table_name] = row.n
  }
  const cols = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'participants' ORDER BY ordinal_position`
  console.log("[verify] base:", info.db, "| Postgres", info.pg)
  console.log("[verify] filas por tabla:", JSON.stringify(counts))
  console.log("[verify] columnas de participants:", cols.map((c) => c.column_name).join(", "))
  console.log("[verify] RESULTADO: VERIFICADO (rama de pruebas, distinta de producción).")
} catch (err) {
  console.log("[verify] RESULTADO: NO VERIFICADO.", err instanceof Error ? err.message : "error desconocido")
  console.log("[verify] No se ejecutan escrituras ni migraciones.")
  process.exit(2)
}
