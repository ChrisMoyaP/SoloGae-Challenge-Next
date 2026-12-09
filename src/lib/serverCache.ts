import { isMockServerEnabled } from "@/mock/guard"
import { realNow } from "@/mock/clock"

/**
 * Caché en memoria del servidor (RF-81).
 *
 * - TTL por entrada (segundos) y coalescencia de peticiones en vuelo (misma clave = misma promesa).
 * - Límite de entradas con expulsión LRU: un acierto mueve la entrada al final; al superar el
 *   máximo se eliminan primero las vencidas y luego las menos usadas recientemente. Evita que
 *   claves por jugador o por día hagan crecer la memoria sin límite en instancias de larga vida.
 * - Invalidación por prefijo (p. ej. tras importar participantes).
 * - Sin dependencias nuevas.
 */
export const SERVER_CACHE_MAX_ENTRIES = 500

interface CacheEntry<T> {
  value: T
  expiresAt: number
}

export interface ServerCache {
  get<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T>
  invalidate(prefix?: string): number
  stats(): { size: number; inFlight: number; hits: number; misses: number; evictions: number }
}

export function createServerCache(opts: { maxEntries?: number; now?: () => number } = {}): ServerCache {
  const maxEntries = Math.max(1, opts.maxEntries ?? SERVER_CACHE_MAX_ENTRIES)
  // Reloj real: el vencimiento no depende del reloj desplazado de la simulación o la DEMO (RF-101).
  const now = opts.now ?? realNow
  const entries = new Map<string, CacheEntry<unknown>>()
  const inFlight = new Map<string, Promise<unknown>>()
  // Generación por clave: una invalidación durante una petición en vuelo descarta su resultado.
  let generation = 0
  const counters = { hits: 0, misses: 0, evictions: 0 }

  function evict() {
    if (entries.size <= maxEntries) return
    const t = now()
    for (const [k, e] of entries) {
      if (e.expiresAt <= t) {
        entries.delete(k)
        counters.evictions++
      }
    }
    // Map conserva el orden de inserción: las primeras son las menos usadas recientemente.
    for (const k of entries.keys()) {
      if (entries.size <= maxEntries) break
      entries.delete(k)
      counters.evictions++
    }
  }

  return {
    async get<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
      const existing = entries.get(key) as CacheEntry<T> | undefined
      if (existing) {
        if (now() < existing.expiresAt) {
          counters.hits++
          entries.delete(key)
          entries.set(key, existing) // LRU: pasa a ser la más reciente
          return existing.value
        }
        entries.delete(key)
      }
      const pending = inFlight.get(key) as Promise<T> | undefined
      if (pending) return pending

      counters.misses++
      const startedGen = generation
      const promise = (async () => {
        try {
          const value = await fetcher()
          if (startedGen === generation && ttlSeconds > 0) {
            entries.set(key, { value, expiresAt: now() + ttlSeconds * 1000 })
            evict()
          }
          return value
        } finally {
          inFlight.delete(key)
        }
      })()
      inFlight.set(key, promise)
      return promise
    },

    invalidate(prefix?: string): number {
      let removed = 0
      if (!prefix) {
        removed = entries.size
        entries.clear()
        generation++
        return removed
      }
      for (const k of [...entries.keys()]) {
        if (k.startsWith(prefix)) {
          entries.delete(k)
          removed++
        }
      }
      // Una respuesta en vuelo con ese prefijo podría traer datos anteriores a la invalidación.
      if ([...inFlight.keys()].some((k) => k.startsWith(prefix))) generation++
      return removed
    },

    stats() {
      return { size: entries.size, inFlight: inFlight.size, ...counters }
    },
  }
}

const shared = createServerCache()

function bypass(): boolean {
  // En pruebas unitarias y en el modo simulación los datos dependen del reloj: sin caché.
  // SERVER_CACHE_IN_TESTS=1 la activa en pruebas específicas (RF-77, RF-81).
  return (Boolean(process.env.VITEST) && process.env.SERVER_CACHE_IN_TESTS !== "1") || isMockServerEnabled()
}

/**
 * Ejecuta `fetcher` y guarda su resultado en memoria durante `ttlSeconds`.
 * Si múltiples llamadas concurrentes solicitan la misma clave mientras está en vuelo,
 * comparten la misma promesa (in-flight request coalescing) para evitar tormentas de requests.
 */
export async function withServerCache<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<T> {
  if (bypass()) return fetcher()
  return shared.get(key, ttlSeconds, fetcher)
}

/** Estadísticas de la caché compartida (diagnóstico y pruebas). */
export function serverCacheStats() {
  return shared.stats()
}

/**
 * Ejecuta una lista de tareas asíncronas limitando la concurrencia máxima.
 * Evita disparar 15+ peticiones simultáneas a la API de Riot que gatillen 429 por segundo.
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return []
  const results = new Array<R>(items.length)
  let nextIndex = 0

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex++
      results[current] = await worker(items[current], current)
    }
  }

  const workersCount = Math.min(Math.max(1, concurrency), items.length)
  await Promise.all(Array.from({ length: workersCount }, () => runWorker()))
  return results
}

export function invalidateServerCache(prefix?: string) {
  shared.invalidate(prefix)
}
