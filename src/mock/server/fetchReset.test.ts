import { afterEach, describe, expect, it, vi } from "vitest"
import { installMockFetch } from "./fetchInterceptor"

/**
 * Modo simulación: el filtro de `fetch` sobrevive a las recompilaciones de `next dev`.
 * Next ejecuta `resetFetch()` (globalThis.fetch = fetch original) y luego vuelve a envolver fetch para
 * su caché (`_nextOriginalFetch`). En ambos casos los hosts externos deben seguir bloqueados o simulados.
 */
type G = typeof globalThis & { __sologaeMockFetch?: unknown }
const g = globalThis as G
const savedDesc = Object.getOwnPropertyDescriptor(globalThis, "fetch")!

afterEach(() => {
  Object.defineProperty(globalThis, "fetch", savedDesc)
  delete g.__sologaeMockFetch
})

describe("REQ-RF-87 interceptación estable del modo simulación", () => {
  it("tras resetFetch (recompilación) el host externo sigue bloqueado y nunca llega al fetch real", async () => {
    const real = vi.fn(async () => new Response("real"))
    Object.defineProperty(globalThis, "fetch", { configurable: true, writable: true, value: real })
    installMockFetch()
    await expect(fetch("https://api.resend.com/emails")).rejects.toThrow(/bloqueado/)

    // Recompilación: Next restaura el fetch original de Node.
    const restored = vi.fn(async () => new Response("real"))
    globalThis.fetch = restored
    await expect(fetch("https://api.resend.com/emails")).rejects.toThrow(/bloqueado/)
    await expect(fetch("https://la2.api.riotgames.com/lol/x")).resolves.toBeInstanceOf(Response)
    expect(restored).not.toHaveBeenCalledWith("https://la2.api.riotgames.com/lol/x", undefined)
    expect(real).not.toHaveBeenCalled()

    // Lo local sigue pasando, ahora por el fetch restaurado.
    await fetch("http://localhost:3101/api/mock/state")
    expect(restored).toHaveBeenCalledTimes(1)
  })

  it("el envoltorio de caché de Next queda sobre el filtro (sin recursión) y reinstalar es idempotente", async () => {
    const real = vi.fn(async () => new Response("real"))
    Object.defineProperty(globalThis, "fetch", { configurable: true, writable: true, value: real })
    installMockFetch()
    const guarded = globalThis.fetch
    const nextWrapped = Object.assign(vi.fn((input: RequestInfo | URL, init?: RequestInit) => guarded(input, init)), { _nextOriginalFetch: guarded })
    globalThis.fetch = nextWrapped
    expect(globalThis.fetch).toBe(nextWrapped)
    await expect(fetch("https://api.resend.com/emails")).rejects.toThrow(/bloqueado/)
    installMockFetch()
    expect(globalThis.fetch).toBe(nextWrapped)
    expect(real).not.toHaveBeenCalled()
  })
})
