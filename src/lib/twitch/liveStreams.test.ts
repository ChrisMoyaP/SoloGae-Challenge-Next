import { describe, it, expect } from "vitest"
import {
  buildTwitchEmbedUrl, chunk, formatLiveDuration, formatViewers, normalizeTwitchLogin,
  orderStreams, resolveSelectedStream, twitchParentDomains,
} from "./liveStreams"
import type { LiveStream } from "@/types/TwitchLive"

const s = (username: string, viewers: number, alias = username): LiveStream => ({
  key: `twitch:${username}`, platform: "twitch", channelUrl: `https://www.twitch.tv/${username}`, videoId: null,
  username, alias, gameName: null, tagLine: null, thumbnailUrl: "", title: "", viewers, startedAt: null, avatarUrl: null,
})

describe("RF-73 utilidades de streams", () => {
  it("valida logins y descarta marcadores administrativos", () => {
    expect(normalizeTwitchLogin(" Canal_Ficticio ")).toBe("canal_ficticio")
    expect(normalizeTwitchLogin("RETIRADO")).toBeNull()
    expect(normalizeTwitchLogin("a b")).toBeNull()
    expect(normalizeTwitchLogin("abc")).toBeNull()
    expect(normalizeTwitchLogin("x".repeat(26))).toBeNull()
    expect(normalizeTwitchLogin("evil&parent=x")).toBeNull()
    expect(normalizeTwitchLogin(null)).toBeNull()
  })

  it("agrupa en lotes de 100", () => {
    const items = Array.from({ length: 205 }, (_, i) => i)
    expect(chunk(items, 100).map((c) => c.length)).toEqual([100, 100, 5])
    expect(chunk([], 100)).toEqual([])
  })

  it("ordena por espectadores y mantiene la selección mientras sigue en directo", () => {
    const list = orderStreams([s("bbbb", 10), s("aaaa", 50), s("cccc", 10)])
    expect(list.map((x) => x.username)).toEqual(["aaaa", "bbbb", "cccc"])
    expect(resolveSelectedStream(list, "twitch:cccc")?.username).toBe("cccc")
    expect(resolveSelectedStream(list, "twitch:ya_no_esta")?.username).toBe("aaaa")
    expect(resolveSelectedStream([], "aaaa")).toBeNull()
  })

  it("construye la URL oficial silenciada con todos los parent", () => {
    const parents = twitchParentDomains("localhost", " sologae.example , LOCALHOST,mal/dominio")
    expect(parents).toEqual(["localhost", "sologae.example"])
    const url = new URL(buildTwitchEmbedUrl("canal_ficticio", parents))
    expect(url.origin).toBe("https://player.twitch.tv")
    expect(url.searchParams.get("muted")).toBe("true")
    expect(url.searchParams.get("channel")).toBe("canal_ficticio")
    expect(url.searchParams.getAll("parent")).toEqual(["localhost", "sologae.example"])
  })

  it("formatea espectadores y duración", () => {
    expect(formatViewers(950)).toBe("950")
    expect(formatViewers(1500)).toMatch(/^1[,.]5 mil$/)
    expect(formatViewers(-1)).toBe("0")
    const now = Date.parse("2026-12-06T12:00:00Z")
    expect(formatLiveDuration("2026-12-06T11:59:30Z", now)).toBe("1 min")
    expect(formatLiveDuration("2026-12-06T09:55:00Z", now)).toBe("2 h 5 min")
    expect(formatLiveDuration("2026-12-06T10:00:00Z", now)).toBe("2 h")
    expect(formatLiveDuration("2026-12-05T09:00:00Z", now)).toBe("1 d 3 h")
    expect(formatLiveDuration("2026-12-04T12:00:00Z", now)).toBe("2 d")
    expect(formatLiveDuration(null, now)).toBeNull()
  })
})
