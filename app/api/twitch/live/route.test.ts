import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const sqlMock = vi.fn()
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

function participants(n: number) {
  return Array.from({ length: n }, (_, i) => ({ alias: `Ficticio ${i}`, game_name: `ficticio${i}`, tag_line: "TST", twitch_username: `canal_ficticio_${i}` }))
}

function stubFetch(handler: Handler) {
  const spy = vi.fn((input: string | URL, init?: RequestInit) => Promise.resolve(handler(new URL(String(input)), init)))
  vi.stubGlobal("fetch", spy)
  return spy
}

const okToken: Handler = () => json({ access_token: "tok-ficticio", expires_in: 3600 })

describe("GET /api/twitch/live (RF-73)", () => {
  beforeEach(() => {
    vi.resetModules()
    sqlMock.mockReset()
    vi.stubEnv("TWITCH_CLIENT_ID", "id-ficticio")
    vi.stubEnv("TWITCH_CLIENT_SECRET", "secreto-ficticio")
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("agrupa los canales en lotes de 100 y devuelve título, espectadores y avatar ordenados", async () => {
    sqlMock.mockResolvedValue([...participants(150), { alias: "Retirado", game_name: "r", tag_line: "T", twitch_username: "RETIRADO" }, { alias: "Mal", game_name: "m", tag_line: "T", twitch_username: "a&b=c" }])
    const fetchSpy = stubFetch((url) => {
      if (url.hostname === "id.twitch.tv") return okToken(url)
      if (url.pathname.endsWith("/streams")) {
        const logins = url.searchParams.getAll("user_login")
        expect(logins.length).toBeLessThanOrEqual(100)
        expect(logins).not.toContain("retirado")
        const live = logins.filter((l) => l === "canal_ficticio_3" || l === "canal_ficticio_120")
        return json({ data: live.map((l) => ({ user_login: l, title: `Título ${l}`, viewer_count: l.endsWith("_120") ? 500 : 20, started_at: "2026-12-06T10:00:00Z", thumbnail_url: `https://static-cdn.jtvnw.net/x-${l}-{width}x{height}.jpg` })) })
      }
      if (url.pathname.endsWith("/users")) return json({ data: url.searchParams.getAll("login").map((l) => ({ login: l, profile_image_url: `https://static-cdn.jtvnw.net/a/${l}.png` })) })
      throw new Error(`inesperado ${url}`)
    })
    const { GET } = await import("./route")
    const res = await GET()
    const body = await res.json()
    expect(body.status).toBe("ok")
    const streamCalls = fetchSpy.mock.calls.filter(([u]) => String(u).includes("/helix/streams"))
    expect(streamCalls).toHaveLength(2) // 150 canales → 2 lotes
    expect(body.streamers.map((s: { username: string }) => s.username)).toEqual(["canal_ficticio_120", "canal_ficticio_3"]) // más espectadores primero
    expect(body.streamers[0]).toMatchObject({ title: expect.stringContaining("Título"), avatarUrl: expect.stringMatching(/^https:\/\//), gameName: expect.any(String), tagLine: "TST" })
    expect(body.streamers[0].thumbnailUrl).toContain("440x248")
  })

  it("nadie en directo → status ok con lista vacía (no es un error)", async () => {
    sqlMock.mockResolvedValue(participants(2))
    stubFetch((url) => (url.hostname === "id.twitch.tv" ? okToken(url) : json({ data: [] })))
    const { GET } = await import("./route")
    expect(await (await GET()).json()).toMatchObject({ status: "ok", streamers: [] })
  })

  it("error de Twitch → status error, sin caché y sin filtrar detalles", async () => {
    sqlMock.mockResolvedValue(participants(2))
    stubFetch((url) => (url.hostname === "id.twitch.tv" ? okToken(url) : json({ message: "boom tok-ficticio" }, 503)))
    const { GET } = await import("./route")
    const res = await GET()
    const body = await res.json()
    expect(body).toMatchObject({ status: "error", streamers: [] })
    expect(res.headers.get("Cache-Control")).toBe("no-store")
    expect(JSON.stringify(body)).not.toContain("tok-ficticio")
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("tok-ficticio")
  })

  it("token vencido (401) → renueva el token y reintenta una sola vez", async () => {
    sqlMock.mockResolvedValue(participants(1))
    let streamCalls = 0
    stubFetch((url) => {
      if (url.hostname === "id.twitch.tv") return okToken(url)
      if (url.pathname.endsWith("/streams")) return ++streamCalls === 1 ? json({}, 401) : json({ data: [] })
      return json({ data: [] })
    })
    const { GET } = await import("./route")
    expect((await (await GET()).json()).status).toBe("ok")
    expect(streamCalls).toBe(2)
  })

  it("sin credenciales de Twitch → status unconfigured sin llamar a Twitch", async () => {
    vi.stubEnv("TWITCH_CLIENT_SECRET", "")
    sqlMock.mockResolvedValue(participants(1))
    const fetchSpy = stubFetch(() => json({}))
    const { GET } = await import("./route")
    expect((await (await GET()).json()).status).toBe("unconfigured")
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("error de base de datos → status error", async () => {
    sqlMock.mockRejectedValue(new Error("db caída"))
    stubFetch(() => json({}))
    const { GET } = await import("./route")
    expect((await (await GET()).json()).status).toBe("error")
  })
})

describe("REQ-RF-MS-09 GET /api/twitch/live con Twitch, Kick y YouTube", () => {
  const mixed = [
    { alias: "Tw", game_name: "tw", tag_line: "T", twitch_username: "canal_tw", stream_url: "https://www.twitch.tv/canal_tw", competition_status: "active" },
    { alias: "Ki", game_name: "ki", tag_line: "T", twitch_username: null, stream_url: "https://kick.com/canal-ki", competition_status: "active" },
    { alias: "Yt", game_name: "yt", tag_line: "T", twitch_username: null, stream_url: "https://www.youtube.com/@canal.yt", competition_status: "active" },
    { alias: "Retirado", game_name: "re", tag_line: "T", twitch_username: null, stream_url: "https://kick.com/retirada", competition_status: "withdrawn" },
    { alias: "Viejo", game_name: "vi", tag_line: "T", twitch_username: "canal_viejo", competition_status: "active" },
  ]
  const handler = (fail: string | null): Handler => (url) => {
    if (fail && url.hostname.includes(fail)) return json({ error: "x" }, 503)
    if (url.hostname === "id.twitch.tv" || url.hostname === "id.kick.com") return json({ access_token: "tok", expires_in: 3600 })
    if (url.pathname === "/helix/streams") return json({ data: [{ user_login: "canal_tw", title: "Tw", viewer_count: 10, started_at: "2026-11-29T20:00:00Z", thumbnail_url: "https://x/{width}x{height}.jpg" }] })
    if (url.pathname === "/helix/users") return json({ data: [] })
    if (url.pathname === "/public/v1/channels") return json({ data: [{ slug: "canal-ki", broadcaster_user_id: 7, stream_title: "Ki", stream: { is_live: true, viewer_count: 30 } }] })
    if (url.pathname === "/public/v1/users") return json({ data: [] })
    if (url.pathname.endsWith("/channels")) return json({ items: [{ contentDetails: { relatedPlaylists: { uploads: "UU1" } }, snippet: {} }] })
    if (url.pathname.endsWith("/playlistItems")) return json({ items: [{ contentDetails: { videoId: "vid1" } }] })
    if (url.pathname.endsWith("/videos")) return json({ items: [{ id: "vid1", snippet: { title: "Yt", liveBroadcastContent: "live" }, liveStreamingDetails: { concurrentViewers: "20" } }] })
    return json({}, 404)
  }

  beforeEach(() => {
    vi.resetModules()
    sqlMock.mockReset()
    for (const [k, v] of Object.entries({ TWITCH_CLIENT_ID: "a", TWITCH_CLIENT_SECRET: "b", KICK_CLIENT_ID: "c", KICK_CLIENT_SECRET: "d", YOUTUBE_API_KEY: "e" })) vi.stubEnv(k, v)
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("una sola lista mezclada y ordenada; sin consultar a los retirados ni usar search.list de YouTube", async () => {
    sqlMock.mockResolvedValue(mixed)
    const spy = stubFetch(handler(null))
    const { GET } = await import("./route")
    const body = await (await GET()).json()
    expect(body.status).toBe("ok")
    expect(body.platforms).toEqual({ twitch: "ok", kick: "ok", youtube: "ok" })
    expect(body.streamers.map((s: { key: string; viewers: number }) => [s.key, s.viewers])).toEqual([["kick:canal-ki", 30], ["youtube:@canal.yt", 20], ["twitch:canal_tw", 10]])
    expect(body.streamers.find((s: { platform: string }) => s.platform === "youtube")).toMatchObject({ videoId: "vid1", channelUrl: "https://www.youtube.com/@canal.yt" })
    const urls = spy.mock.calls.map(([u]) => String(u))
    expect(urls.some((u) => u.includes("retirada"))).toBe(false)
    expect(urls.some((u) => u.includes("/search"))).toBe(false)
    // El usuario de Twitch heredado (sin stream_url) se consulta en el mismo lote de Helix.
    expect(urls.filter((u) => u.includes("/helix/streams"))).toHaveLength(1)
    expect(urls.find((u) => u.includes("/helix/streams"))).toContain("user_login=canal_viejo")
  })

  it("el fallo de una plataforma no oculta las demás", async () => {
    sqlMock.mockResolvedValue(mixed)
    stubFetch(handler("kick"))
    const { GET } = await import("./route")
    const res = await GET()
    const body = await res.json()
    expect(body.status).toBe("ok")
    expect(body.platforms).toEqual({ twitch: "ok", kick: "error", youtube: "ok" })
    expect(body.streamers.map((s: { platform: string }) => s.platform).sort()).toEqual(["twitch", "youtube"])
    expect(res.headers.get("Cache-Control")).toBe("no-store")
  })

  it("plataforma sin credenciales → unconfigured, sin llamarla", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "")
    sqlMock.mockResolvedValue(mixed)
    const spy = stubFetch(handler(null))
    const { GET } = await import("./route")
    const body = await (await GET()).json()
    expect(body.platforms.youtube).toBe("unconfigured")
    expect(spy.mock.calls.some(([u]) => String(u).includes("googleapis"))).toBe(false)
  })
})
