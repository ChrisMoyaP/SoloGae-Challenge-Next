import type { Route } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { playerProfile } from "./fixtures/mock-data"
import { buildPlayerUrl } from "@/utils/playerUrl"
import type { MatchSummary } from "@/types/MatchSummary"

const PROFILE = buildPlayerUrl("MockAlfa", "E2E")
const TOTAL = 31
const BASE_TS = Date.parse("2026-12-20T23:00:00-03:00")

function match(i: number): MatchSummary {
  return {
    matchId: `LA2_HIST_${String(i).padStart(2, "0")}`,
    win: i % 2 === 0,
    championName: "Ahri",
    kills: i, deaths: 2, assists: 5,
    duration: 1800, teamPosition: "MIDDLE", totalMinionsKilled: 180,
    // Inventario real con huecos: 3 objetos + 3 espacios vacíos.
    item0: 3089, item1: 0, item2: 3020, item3: 0, item4: 6655, item5: 0,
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
})
