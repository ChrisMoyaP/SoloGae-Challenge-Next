import { describe, expect, it } from "vitest"
import { parseStreamUrl, resolveParticipantStream } from "./streamUrl"

const ok = (input: string) => {
  const r = parseStreamUrl(input)
  if (!r.ok) throw new Error(`esperaba válido: ${input} → ${r.error}`)
  return r.value
}
const err = (input: string) => {
  const r = parseStreamUrl(input)
  if (r.ok) throw new Error(`esperaba error: ${input}`)
  return r.error
}

describe("REQ-RF-C8-03 detección y normalización del enlace de streaming", () => {
  it("Twitch: URL, sin protocolo, móvil, http, mayúsculas, parámetros y usuario suelto", () => {
    for (const input of ["https://www.twitch.tv/Canal_Uno", "twitch.tv/canal_uno", "http://m.twitch.tv/canal_uno/", "https://twitch.tv/canal_uno?ref=x#a", "canal_uno", "@Canal_Uno"]) {
      expect(ok(input)).toEqual({ platform: "twitch", channel: "canal_uno", url: "https://www.twitch.tv/canal_uno" })
    }
  })

  it("Kick: dominio con y sin www; slug en minúsculas", () => {
    expect(ok("https://www.kick.com/Canal-Dos/")).toEqual({ platform: "kick", channel: "canal-dos", url: "https://kick.com/canal-dos" })
    expect(ok("kick.com/canal_dos?x=1")?.url).toBe("https://kick.com/canal_dos")
  })

  it("YouTube: @handle (con pestaña /live o /streams) e id de canal", () => {
    expect(ok("https://www.youtube.com/@Canal.Tres/live")).toEqual({ platform: "youtube", channel: "@canal.tres", url: "https://www.youtube.com/@canal.tres" })
    expect(ok("m.youtube.com/@canal_tres/streams")?.url).toBe("https://www.youtube.com/@canal_tres")
    const id = "UC" + "a".repeat(22)
    expect(ok(`https://youtube.com/channel/${id}`)).toEqual({ platform: "youtube", channel: id, url: `https://www.youtube.com/channel/${id}` })
  })

  it("vacío = sin canal (transmitir no es obligatorio)", () => {
    expect(ok("")).toBeNull()
    expect(ok("   ")).toBeNull()
  })

  it("rechaza videos, clips, formatos antiguos, otros dominios y el marcador RETIRADO", () => {
    expect(err("https://www.twitch.tv/canal_uno/clip/abc")).toMatch(/canal/)
    expect(err("https://www.twitch.tv/videos/123")).toMatch(/canal/)
    expect(err("https://www.youtube.com/watch?v=abcdefghijk")).toMatch(/video/)
    expect(err("https://youtu.be/abcdefghijk")).toMatch(/video/)
    expect(err("https://www.youtube.com/live/abcdefghijk")).toMatch(/video/)
    expect(err("https://www.youtube.com/c/CanalViejo")).toMatch(/antiguo/)
    expect(err("https://kick.com/video/123")).toMatch(/Kick/)
    expect(err("https://example.com/canal")).toMatch(/Plataforma no admitida/)
    expect(err("javascript:alert(1)")).toBeTruthy()
    expect(err("https://user:pw@twitch.tv/canal_uno")).toBeTruthy()
    expect(err("RETIRADO")).toMatch(/estado competitivo/)
    expect(err("abc")).toMatch(/Twitch/)
    expect(err("con espacio")).toBeTruthy()
  })

  it("resolveParticipantStream: stream_url primero; si no, el usuario de Twitch heredado", () => {
    expect(resolveParticipantStream("https://kick.com/canal", "otro_canal")?.platform).toBe("kick")
    expect(resolveParticipantStream(null, "Canal_Viejo")).toEqual({ platform: "twitch", channel: "canal_viejo", url: "https://www.twitch.tv/canal_viejo" })
    expect(resolveParticipantStream(null, "RETIRADO")).toBeNull()
    expect(resolveParticipantStream("", "")).toBeNull()
    expect(resolveParticipantStream("https://example.com/x", "a&b=c")).toBeNull()
  })
})
