import type { Route } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { playerProfile } from "./fixtures/mock-data"
import { buildPlayerUrl } from "@/utils/playerUrl"
import { evaluateMatch, type ScorePlayer } from "@/lib/soloScore"
import type { MatchSummary } from "@/types/MatchSummary"

const PROFILE = buildPlayerUrl("MockAlfa", "E2E")
const TOTAL = 31
const BASE_TS = Date.parse("2026-12-20T23:00:00-03:00")

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]
/** Nota real sobre diez jugadores ficticios; el propio es el Mid azul. Sin CS ni visión (partida antigua): sin evaluación. */
function performance(i: number, full: boolean) {
  const players = Array.from({ length: 10 }, (_, k): ScorePlayer => ({
    teamId: k < 5 ? 100 : 200, role: ROLES[k % 5], kills: 6, deaths: 6, assists: 6, cs: 170, damageToChampions: 14000, visionScore: 30,
  }))
  players[2] = { ...players[2], kills: i, deaths: 2, assists: 5, cs: full ? 192 : null, damageToChampions: 19500, visionScore: full ? 18 : null }
  return evaluateMatch(players, 1800, i % 2 === 0 ? 200 : 100)[2]
}

function match(i: number): MatchSummary {
  const full = i % 2 === 0 // pares: ingesta ampliada; impares: partida antigua sin esos datos
  return {
    matchId: `LA2_HIST_${String(i).padStart(2, "0")}`,
    win: i % 2 === 0,
    championName: "Ahri",
    kills: i, deaths: 2, assists: 5,
    duration: 1800, teamPosition: "MIDDLE", totalMinionsKilled: 180,
    // Inventario real con huecos: 3 objetos + 3 espacios vacíos.
    item0: 3089, item1: 0, item2: 3020, item3: 0, item4: 6655, item5: 0,
    neutralMinionsKilled: full ? 12 : null, damageToChampions: 19500, damageToChampionsEstimated: !full,
    damageTotal: full ? 152000 : null, damageTaken: full ? 24000 : null, maxDamageToChampions: full ? 39000 : null, maxDamageTaken: full ? 32000 : null,
    wardsPlaced: full ? 0 : null, wardsKilled: full ? 3 : null, visionScore: full ? 18 : null, performance: performance(i, full),
    killParticipation: 0.5, damagePerMinute: 650, keystoneId: null,
    gameStartTimestamp: BASE_TS - i * 3_600_000,
    participants: [{ championName: "Ahri", teamId: 100, name: "MockAlfa" }],
  }
}
const ALL = Array.from({ length: TOTAL }, (_, i) => match(i))

/** Paginación real por offset/limit sobre 31 partidas (como la API de Neon). */
async function fulfillMatches(route: Route) {
  const url = new URL(route.request().url())
  const offset = Number(url.searchParams.get("offset") ?? 0)
  const limit = Number(url.searchParams.get("limit") ?? 10)
  const matches = ALL.slice(offset, offset + limit)
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ matches, total: TOTAL, offset, limit, hasMore: offset + matches.length < TOTAL }) })
}

test.describe("REQ-RF-C9-07 historial completo e imágenes de objetos (OBS-05/OBS-07)", () => {
  test.beforeEach(async ({ page, mockApi }) => {
    await page.clock.setFixedTime(new Date("2026-12-21T12:00:00-03:00"))
    // Resumen: /api/player entrega las 5 últimas (con accesorio item6).
    mockApi("/api/player", { ...playerProfile, matches: ALL.slice(0, 5).map((m) => ({ ...m, item6: 3340 })) })
    mockApi("/api/player/history", { timeZone: "America/Santiago", event: { start: "2026-12-13T03:00:00.000Z", end: "2027-01-13T03:00:00.000Z" }, lastSyncMs: null, matches: [], snapshots: [] })
    await page.route("**/api/player/matches?**", fulfillMatches)
  })

  test("Resumen muestra 5; Ver todas abre Historial y pagina de 10 en 10 sin duplicados", async ({ page, evidence, errorLog }) => {
    await page.goto(PROFILE)
    await expect(page.getByTestId("match-card")).toHaveCount(5)

    await page.getByTestId("ver-todas-partidas").click()
    await expect(page.getByRole("button", { name: "Historial" })).toHaveClass(/active/)
    const history = page.getByTestId("match-history")
    await expect(history.getByTestId("match-card")).toHaveCount(10)
    await expect(history.getByTestId("match-history-count")).toHaveText("10 de 31 partidas")
    await evidence("historial-pagina-1")

    const more = history.getByTestId("match-history-more")
    for (const loaded of [20, 30, 31]) {
      await more.click()
      await expect(history.getByTestId("match-card")).toHaveCount(loaded)
      await expect(history.getByTestId("match-history-count")).toHaveText(`${loaded} de 31 partidas`)
    }
    await expect(more).toHaveCount(0)

    const ids = await history.getByTestId("match-card").evaluateAll((els) => els.map((e) => e.getAttribute("data-match-id")))
    expect(new Set(ids).size).toBe(TOTAL)
    expect(ids).toEqual(ALL.map((m) => m.matchId)) // de la más reciente a la más antigua
    await evidence("historial-completo")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("el detalle muestra las imágenes PNG de los objetos y distingue espacios vacíos", async ({ page, evidence, errorLog }) => {
    await page.goto(PROFILE)
    await page.getByTestId("match-card").first().click()
    const items = page.getByTestId("match-items").first()
    const images = items.getByTestId("item-slot-image")
    await expect(images).toHaveCount(4) // 3 objetos + accesorio
    await expect(items.getByTestId("item-slot-empty")).toHaveCount(3)
    await expect(images.first()).toHaveAttribute("src", /\/img\/item\/3089\.png$/)
    // Las imágenes cargan de verdad desde Data Dragon (antes: .svg → 403).
    await expect.poll(() => images.evaluateAll((els) => els.every((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0))).toBe(true)
    await expect(items.getByTestId("item-slot-broken")).toHaveCount(0)
    await items.scrollIntoViewIfNeeded()
    await evidence("detalle-objetos")

    // Historial (Neon): expandir también funciona; sin dato de accesorio no hay séptimo espacio.
    await page.getByRole("button", { name: "Historial" }).click()
    const card = page.getByTestId("match-history").getByTestId("match-card").nth(3)
    await card.click()
    await expect(card.getByTestId("item-slot-image")).toHaveCount(3)
    await expect(card.getByTestId("item-slot-empty")).toHaveCount(3)
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("Ranking, Resumen e Historial muestran los mismos datos; desconocido ≠ 0 y SoloGae Score", async ({ page, evidence, errorLog }) => {
    const read = async (scope: ReturnType<typeof page.locator>, i: number) => {
      const card = scope.getByTestId("match-card").nth(i)
      const text = async (id: string) => (await card.getByTestId(id).innerText()).replace(/\s+/g, " ").trim()
      return { dealt: await text("match-damage-dealt"), taken: await text("match-damage-taken"), wards: await text("match-wards"), perf: await text("match-performance"), cs: await text("match-cs"), bars: await card.locator(".mc-bar").count() }
    }
    const noOverflow = async () => expect(await page.evaluate(() => [...document.querySelectorAll(".mc-row")].filter((r) => r.scrollWidth > r.clientWidth + 1).length)).toBe(0)

    await page.goto("/ranking")
    await page.locator(".participants-table tbody tr", { hasText: "MockAlfa" }).first().locator("td").nth(1).click()
    const ranking = page.getByTestId("ranking-match-history")
    await expect(ranking.getByTestId("match-card")).toHaveCount(10)
    const nueva = await read(ranking, 0)
    const antigua = await read(ranking, 1)
    expect(nueva).toMatchObject({ dealt: "A campeones 19.500", taken: "Recibido 24.000", bars: 2, cs: "192 CS 6.4 /min" })
    expect(nueva.wards).toContain("0 / 3")
    expect(antigua).toMatchObject({ dealt: "A campeones ≈ 19.500", taken: "Recibido —", bars: 0, cs: "— CS — /min", perf: "Sin evaluación" })
    expect(antigua.wards).toContain("— / —")
    const own = ALL[0].performance
    expect(own).toMatchObject({ status: "final", tied: false })
    expect(nueva.perf).toMatch(new RegExp(`^${own.score!.toFixed(1)} Nota ${own.position}\\.º (MVP|ACE|Posición)$`))
    await noOverflow()
    await ranking.scrollIntoViewIfNeeded()
    await evidence("unificado-ranking")

    // Pulsar la nota abre su detalle sin desplegar la tarjeta.
    const score = ranking.getByTestId("match-card").first().getByTestId("match-performance").getByRole("button")
    await score.click()
    const tip = page.getByRole("tooltip")
    await expect(tip).toContainText("SoloGae Score v1")
    await expect(tip).toContainText("Nota definitiva · Rol: Mid")
    await expect(tip).toContainText("no oficial de Riot")
    await expect(tip.locator("tbody tr")).toHaveCount(5)
    await expect(ranking.getByTestId("match-detail")).toHaveCount(0)
    const box = (await tip.boundingBox())!
    expect(box.x >= 0 && box.x + box.width <= page.viewportSize()!.width).toBe(true)
    await evidence("score-detalle")
    await page.keyboard.press("Escape")
    await expect(tip).toHaveCount(0)

    await page.goto(PROFILE)
    await expect(page.getByTestId("match-card")).toHaveCount(5)
    expect(await read(page.locator("body"), 0)).toEqual(nueva)
    expect(await read(page.locator("body"), 1)).toEqual(antigua)
    await noOverflow()
    await page.getByTestId("match-card").first().click()
    await expect(page.getByTestId("match-detail")).toContainText("152.000")
    await evidence("unificado-resumen")

    await page.getByTestId("ver-todas-partidas").click()
    const history = page.getByTestId("match-history")
    await expect(history.getByTestId("match-card")).toHaveCount(10)
    expect(await read(history, 0)).toEqual(nueva)
    expect(await read(history, 1)).toEqual(antigua)
    await noOverflow()
    await evidence("unificado-historial")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
