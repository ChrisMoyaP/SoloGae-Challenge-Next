import { expect, test } from "./fixture"

/** RF-88 — En simulación los procesos reales están bloqueados y nada sale a servicios externos. */
test.describe("REQ-RF-88 aislamiento del modo simulación", () => {
  test("procesos reales deshabilitados (setup, snapshot, ingesta, depuración)", async ({ request }) => {
    for (const url of ["/api/setup", "/api/snapshot", "/api/ingest-matches", "/api/match-debug"]) {
      const res = await request.get(url, { headers: { Authorization: "Bearer simulacion-inerte-cron-secret-no-usar-0000" } })
      expect(res.status(), url).toBe(403)
    }
  })

  test("Riot y Twitch responden desde la simulación (sin red)", async ({ request }) => {
    const player = await request.get("/api/player?gameName=AuroraBoreal&tagLine=SIM")
    expect(player.status()).toBe(200)
    expect((await player.json()).soloQ.tier).toBeTruthy()
    const live = await request.get("/api/twitch/live")
    expect((await live.json()).status).toBe("ok")
  })

  test("los JSON originales no se exponen como archivos públicos", async ({ request }) => {
    for (const url of ["/mocks/data/matches.json", "/data/matches.json", "/matches.json"]) {
      expect((await request.get(url)).status(), url).toBe(404)
    }
  })
})
