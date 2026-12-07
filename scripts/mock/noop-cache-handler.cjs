/**
 * Caché de Next.js desactivada para el modo simulación (`pnpm dev:mock`): los datos dependen del
 * reloj y del escenario simulados, así que nunca se reutiliza una respuesta guardada.
 * Solo se carga cuando SOLOGAE_MOCK=1 (ver next.config.ts).
 */
module.exports = class NoopCacheHandler {
  async get() {
    return null
  }
  async set() {}
  async revalidateTag() {}
  resetRequestCache() {}
}
