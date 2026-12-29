import { describe, it, expect, vi } from "vitest"

vi.mock("@/lib/db", () => ({
  default: vi.fn(async () => [
    { alias: "Nico", game_name: "Nico", tag_line: "LAS", puuid: "puuid-privado-nico", region: "LA2" },
  ]),
}))

// Ciclo 9: la partida en curso la guarda el trabajo programado; la ruta la lee de Neon.
vi.mock("@/lib/liveStatus", () => ({
  getStoredActiveGame: vi.fn(async () => ({
    gameId: 99,
    gameQueueConfigId: 420,
    gameLength: 600,
    gameStartTime: 1,
    participants: Array.from({ length: 10 }, (_, i) => ({
      puuid: i === 3 ? "puuid-privado-nico" : `puuid-ajeno-${i}`,
      riotId: i === 3 ? "Nico#LAS" : `Ajeno${i}#XX`,
      championId: i + 1,
      teamId: i < 5 ? 100 : 200,
      spell1Id: 4,
      spell2Id: 14,
    })),
  })),
}))

vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })))

import { GET } from "./route"

describe("RF-109 — /api/riot/live-games", () => {
  it("identifica al participante en la partida sin publicar ningún PUUID", async () => {
    const res = await GET()
    const text = await res.text()
    expect(text).not.toMatch(/puuid/i)
    const body = JSON.parse(text)
    expect(body.games).toHaveLength(1)
    const players = body.games[0].players
    expect(players).toHaveLength(10)
    expect(players[3]).toMatchObject({ isTracked: true, trackedAlias: "Nico" })
    expect(players.filter((p: { isTracked: boolean }) => p.isTracked)).toHaveLength(1)
    expect(body.games[0].trackedAliases).toEqual(["Nico"])
  })
})
