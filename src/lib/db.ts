import { neon } from "@neondatabase/serverless"
import { isMockServerEnabled } from "@/mock/guard"
import { createMockSql } from "@/mock/server/sql"

/**
 * Cliente SQL. En el modo simulación (solo `pnpm dev:mock`, ver src/mock/guard.ts) se sustituye
 * por un emulador en memoria que nunca abre conexiones; en cualquier otro caso es Neon.
 */
const sql = isMockServerEnabled()
  ? (createMockSql() as unknown as ReturnType<typeof neon>)
  : neon(process.env.DATABASE_URL!)

export default sql
