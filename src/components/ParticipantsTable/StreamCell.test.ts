import { describe, expect, it } from "vitest"
import { streamCellState } from "./StreamCell"
import type { TwitchLiveResponse } from "@/types/TwitchLive"
import type { StreamChannel } from "@/lib/streams/streamUrl"

const ch = (platform: StreamChannel["platform"], channel: string): StreamChannel => ({ platform, channel, url: `https://x/${channel}` })
const live = (keys: string[], extra: Partial<TwitchLiveResponse> = {}): TwitchLiveResponse =>
  ({ status: "ok", checkedAt: 0, streamers: keys.map((key) => ({ key }) as TwitchLiveResponse["streamers"][number]), ...extra })

describe("OBS-02 — estado «En directo» del Ranking desde la consulta compartida", () => {
  it("en directo según la lista compartida (Twitch, Kick y YouTube), independiente de «En partida»", () => {
    const data = live(["twitch:flyypy", "kick:abc", "youtube:@yt"])
    expect(streamCellState(ch("twitch", "flyypy"), data)).toBe("live")
    expect(streamCellState(ch("kick", "abc"), data)).toBe("live")
    expect(streamCellState(ch("youtube", "@yt"), data)).toBe("live")
    expect(streamCellState(ch("twitch", "diego"), data)).toBe("offline")
  })
  it("un error o una plataforma sin configurar nunca se muestra como «Desconectado»", () => {
    expect(streamCellState(ch("twitch", "a"), undefined)).toBe("unknown") // cargando o consulta fallida
    expect(streamCellState(ch("twitch", "a"), live([], { status: "error" }))).toBe("unknown")
    const partial = live(["twitch:a"], { platforms: { twitch: "ok", kick: "error", youtube: "unconfigured" } })
    expect(streamCellState(ch("kick", "b"), partial)).toBe("unknown")
    expect(streamCellState(ch("youtube", "@c"), partial)).toBe("unknown")
    expect(streamCellState(ch("twitch", "z"), partial)).toBe("offline")
  })
})
