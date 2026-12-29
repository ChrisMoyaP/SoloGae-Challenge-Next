import { neon } from "@neondatabase/serverless"
import { isDemoMode, isMockDataEnabled } from "@/mock/guard"
import { createMockSql } from "@/mock/server/sql"
import { registerMockServer } from "@/mock/server/register"

/**
 * Cliente SQL. En el modo simulación (solo `pnpm dev:mock`) y en el modo DEMO (RF-101,
 * DEMO_MODE=true) se sustituye por un emulador en memoria de solo lectura que nunca abre
 * conexiones (ver src/mock/guard.ts); en cualquier otro caso es Neon. En DEMO no hay alternativa:
 * si los datos ficticios no cargan, la consulta falla (nunca se usa DATABASE_URL).
 */
// DEMO: reloj y `fetch` simulados también si este módulo se carga antes que instrumentation.
if (isDemoMode()) registerMockServer()

const sql = isMockDataEnabled()
  ? (createMockSql() as unknown as ReturnType<typeof neon>)
  : neon(process.env.DATABASE_URL!)

export default sql
