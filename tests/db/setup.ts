import { connectVerifiedTestingDb } from "../../scripts/testing-db/connection.mjs"

/**
 * Se ejecuta antes de importar cada archivo de prueba @db. Solo si el destino se verifica
 * se redirige DATABASE_URL (que lee @/lib/db) a la rama de pruebas. Nunca a producción.
 */
if (process.env.E2E_DATABASE_URL) {
  await connectVerifiedTestingDb() // lanza si el destino no es la rama de pruebas
  process.env.DATABASE_URL = process.env.E2E_DATABASE_URL
  process.env.SOLOGAE_DB_VERIFIED = "1"
} else {
  // Sin base de pruebas: @/lib/db apunta a un host inexistente y las pruebas se omiten.
  process.env.DATABASE_URL = "postgresql://db_blocked:db_blocked@sologae-db-blocked.invalid/none"
}

export {}
