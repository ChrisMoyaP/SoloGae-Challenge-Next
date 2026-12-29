import { describe, expect, it, vi } from "vitest"
import { createServerCache } from "./serverCache"

/** RF-81 — Caché del servidor acotada: TTL, máximo de entradas, LRU e invalidación. */
describe("createServerCache (RF-81)", () => {
  function setup(maxEntries = 3) {
    let t = 1_000
    const cache = createServerCache({ maxEntries, now: () => t })
    return { cache, advance: (ms: number) => { t += ms } }
  }
  const val = (v: string) => vi.fn(async () => v)

  it("TTL: reutiliza dentro del plazo y vuelve a consultar al vencer", async () => {
    const { cache, advance } = setup()
    const f = val("a")
    await cache.get("k", 10, f)
    advance(9_999)
    await cache.get("k", 10, f)
    expect(f).toHaveBeenCalledTimes(1)
    advance(1)
    await cache.get("k", 10, f)
    expect(f).toHaveBeenCalledTimes(2)
  })

  it("máximo de entradas con expulsión LRU (un acierto renueva la entrada)", async () => {
    const { cache } = setup(3)
    for (const k of ["a", "b", "c"]) await cache.get(k, 60, val(k))
    await cache.get("a", 60, val("x")) // "a" pasa a ser la más reciente
    await cache.get("d", 60, val("d")) // expulsa "b"
    expect(cache.stats().size).toBe(3)
    const b = val("b2")
    const a = val("a2")
    await cache.get("a", 60, a)
    await cache.get("b", 60, b)
    expect(a).not.toHaveBeenCalled()
    expect(b).toHaveBeenCalledTimes(1)
    expect(cache.stats().evictions).toBeGreaterThanOrEqual(2)
  })

  it("expulsa primero las entradas vencidas", async () => {
    const { cache, advance } = setup(2)
    await cache.get("corta", 1, val("1"))
    await cache.get("larga", 60, val("2"))
    advance(2_000)
    await cache.get("nueva", 60, val("3"))
    const larga = val("otra")
    await cache.get("larga", 60, larga)
    expect(larga).not.toHaveBeenCalled()
  })

  it("coalescencia: llamadas concurrentes comparten la misma consulta", async () => {
    const { cache } = setup()
    let resolve!: (v: string) => void
    const f = vi.fn(() => new Promise<string>((r) => { resolve = r }))
    const p1 = cache.get("k", 60, f)
    const p2 = cache.get("k", 60, f)
    resolve("ok")
    expect(await Promise.all([p1, p2])).toEqual(["ok", "ok"])
    expect(f).toHaveBeenCalledTimes(1)
  })

  it("invalidación por prefijo, total y de respuestas en vuelo", async () => {
    const { cache } = setup(10)
    await cache.get("api:a", 60, val("1"))
    await cache.get("riot:b", 60, val("2"))
    expect(cache.invalidate("api:")).toBe(1)
    expect(cache.stats().size).toBe(1)

    let resolve!: (v: string) => void
    const p = cache.get("api:c", 60, () => new Promise<string>((r) => { resolve = r }))
    cache.invalidate("api:") // llega después de iniciar la consulta
    resolve("viejo")
    expect(await p).toBe("viejo")
    const f = val("nuevo")
    expect(await cache.get("api:c", 60, f)).toBe("nuevo") // el resultado anterior no quedó guardado
    expect(cache.invalidate()).toBe(2)
  })

  it("un error no se guarda en caché", async () => {
    const { cache } = setup()
    await expect(cache.get("k", 60, async () => { throw new Error("x") })).rejects.toThrow("x")
    expect(await cache.get("k", 60, val("ok"))).toBe("ok")
  })
})
