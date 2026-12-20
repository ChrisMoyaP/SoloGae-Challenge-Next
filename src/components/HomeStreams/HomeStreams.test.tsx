// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import HomeStreams, { STREAMS_EMPTY_TEXT, STREAMS_EMPTY_TITLE, STREAMS_ERROR_TEXT } from "./index"
import type { LiveStream, TwitchLiveResponse } from "@/types/TwitchLive"

const stream = (n: number, viewers: number): LiveStream => ({
  key: `twitch:canal_ficticio_${n}`, platform: "twitch", channelUrl: `https://www.twitch.tv/canal_ficticio_${n}`, videoId: null,
  username: `canal_ficticio_${n}`, alias: `Ficticio ${n}`, gameName: `ficticio${n}`, tagLine: "TST",
  thumbnailUrl: `https://static-cdn.jtvnw.net/t${n}.jpg`, title: `Título ficticio ${n}`, viewers,
  startedAt: new Date(Date.now() - 65 * 60_000).toISOString(), avatarUrl: null,
})

function mockResponse(body: TwitchLiveResponse | null, status = 200) {
  const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify(body ?? { error: "x" }), { status, headers: { "content-type": "application/json" } }))
  vi.stubGlobal("fetch", fetchSpy)
  return fetchSpy
}

function renderStreams() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><HomeStreams /></QueryClientProvider>)
}

describe("HomeStreams (RF-73 / RF-74)", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}))
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("sin participantes en directo muestra el televisor durmiendo y los textos exactos", async () => {
    mockResponse({ status: "ok", checkedAt: 1, streamers: [] })
    renderStreams()
    expect(await screen.findByText(STREAMS_EMPTY_TITLE)).toBeDefined()
    expect(screen.getByText(STREAMS_EMPTY_TEXT)).toBeDefined()
    expect(STREAMS_EMPTY_TITLE).toBe("No hay participantes en directo")
    expect(STREAMS_EMPTY_TEXT).toBe("Cuando un participante comience a transmitir, podrás ver su stream aquí.")
    expect(screen.getByRole("img", { name: "Televisor durmiendo" })).toBeDefined()
    expect(document.querySelector("iframe")).toBeNull()
  })

  it("si Twitch falla muestra el error, distinto de 'sin directos'", async () => {
    mockResponse({ status: "error", checkedAt: 1, streamers: [] })
    renderStreams()
    expect(await screen.findByText(STREAMS_ERROR_TEXT)).toBeDefined()
    expect(STREAMS_ERROR_TEXT).toBe("No se pudo comprobar el estado de los streams.")
    expect(screen.queryByText(STREAMS_EMPTY_TITLE)).toBeNull()
  })

  it("error HTTP también se informa como error", async () => {
    const fetchSpy = mockResponse(null, 500)
    renderStreams()
    // La consulta reintenta una vez (≈1 s) antes de informar el error.
    expect(await screen.findByText(STREAMS_ERROR_TEXT, undefined, { timeout: 4000 })).toBeDefined()
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it.each([1, 2, 3, 6])("con %i stream(s): un solo reproductor silenciado y lista completa", async (n) => {
    mockResponse({ status: "ok", checkedAt: 1, streamers: Array.from({ length: n }, (_, i) => stream(i + 1, 100 - i)) })
    renderStreams()
    await screen.findByRole("navigation", { name: "Participantes en directo" })
    const frames = document.querySelectorAll("iframe")
    expect(frames).toHaveLength(1)
    const url = new URL(frames[0].getAttribute("src")!)
    expect(url.origin).toBe("https://player.twitch.tv")
    expect(url.searchParams.get("muted")).toBe("true")
    expect(url.searchParams.get("channel")).toBe("canal_ficticio_1")
    expect(url.searchParams.getAll("parent")).toContain("localhost")
    expect(screen.queryAllByRole("button", { pressed: false })).toHaveLength(n - 1)
    expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(1)
    expect(screen.getByRole("heading", { name: "Ficticio 1" })).toBeDefined()
  })

  it("cambiar de stream reemplaza el canal del mismo reproductor sin recargar", async () => {
    const fetchSpy = mockResponse({ status: "ok", checkedAt: 1, streamers: [stream(1, 50), stream(2, 40), stream(3, 30)] })
    renderStreams()
    await screen.findByRole("navigation", { name: "Participantes en directo" })
    const frame = document.querySelector("iframe")!
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Ficticio 3/ })))
    await waitFor(() => expect(new URL(frame.getAttribute("src")!).searchParams.get("channel")).toBe("canal_ficticio_3"))
    expect(document.querySelectorAll("iframe")).toHaveLength(1)
    expect(document.querySelector("iframe")).toBe(frame) // mismo elemento, solo cambia el canal
    expect(screen.getByRole("button", { name: /Ficticio 3/ }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("heading", { name: "Ficticio 3" })).toBeDefined()
    expect(screen.getByText("Título ficticio 3")).toBeDefined()
    expect(screen.getByText("1 h 5 min")).toBeDefined()
    expect(fetchSpy).toHaveBeenCalledTimes(1) // seleccionar no vuelve a consultar
  })
})
