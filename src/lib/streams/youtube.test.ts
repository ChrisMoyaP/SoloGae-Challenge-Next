import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { YOUTUBE_BACKOFF_MS, fetchYouTubeLive, resetYouTubeBackoff } from "./youtube"

/** Ciclo 8 — Protección frente al agotamiento de la cuota de YouTube Data API v3. */
const quotaBody = { error: { code: 403, errors: [{ reason: "quotaExceeded" }] } }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

describe("REQ-RF-MS-09 cuota de YouTube", () => {
  beforeEach(() => {
    vi.stubEnv("YOUTUBE_API_KEY", "clave-de-prueba")
    resetYouTubeBackoff()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it("cuota agotada: falla una vez y suspende las consultas 1 h sin volver a llamar a la API", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(quotaBody, 403))
    await expect(fetchYouTubeLive(["@cuota_a"])).rejects.toThrow(/quotaExceeded/)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await expect(fetchYouTubeLive(["@cuota_b"])).rejects.toThrow(/en pausa/)
    vi.setSystemTime(Date.now() + YOUTUBE_BACKOFF_MS.quota - 1000)
    await expect(fetchYouTubeLive(["@cuota_c"])).rejects.toThrow(/en pausa/)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.setSystemTime(Date.now() + 2000) // pasada la pausa, se vuelve a consultar
    await expect(fetchYouTubeLive(["@cuota_d"])).rejects.toThrow(/quotaExceeded/)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("un error ajeno a la cuota (404) no suspende las consultas", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({ error: { errors: [{ reason: "notFound" }] } }, 404))
    await expect(fetchYouTubeLive(["@otro_a"])).rejects.toThrow(/404/)
    await expect(fetchYouTubeLive(["@otro_b"])).rejects.toThrow(/404/)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("el mensaje de error nunca incluye la clave", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(quotaBody, 403))
    await expect(fetchYouTubeLive(["@sin_clave"])).rejects.not.toThrow(/clave-de-prueba/)
  })
})

describe("Ciclo 9 — caché de directos de YouTube según la cantidad de canales", () => {
  it("mantiene 120 s con pocos canales y crece para no superar el presupuesto diario", async () => {
    const { youtubeLiveTtlSeconds, YOUTUBE_DAILY_BUDGET } = await import("./youtube")
    expect(youtubeLiveTtlSeconds(1)).toBe(120)
    expect(youtubeLiveTtlSeconds(3)).toBe(120)
    for (const n of [10, 20, 30]) {
      const ttl = youtubeLiveTtlSeconds(n)
      const unitsPerDay = (n + 1) * (86_400 / ttl)
      expect(unitsPerDay).toBeLessThanOrEqual(YOUTUBE_DAILY_BUDGET)
    }
    expect(youtubeLiveTtlSeconds(30)).toBeLessThanOrEqual(15 * 60) // con 30 canales, < 15 min
  })
})
