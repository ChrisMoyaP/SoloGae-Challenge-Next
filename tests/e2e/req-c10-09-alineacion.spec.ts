import type { Page } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { coincidencias } from "./fixtures/mock-data"

const HOUR = 3_600_000
const recent = [
  { alias: "Ana", win: true, kills: 1, deaths: 0, assists: 2, duration: 1800, ago: 1 },
  { alias: "InvocadorLargo16", win: false, kills: 21, deaths: 14, assists: 33, duration: 1800, ago: 30 },
  { alias: "Beto", win: true, kills: 0, deaths: 1, assists: 0, duration: 90, ago: 500 },
].map((m, i) => ({ ...m, matchId: `LA2_${i}`, gameName: m.alias, tagLine: "E2E", championName: "Ahri", gameStartTimestamp: Date.now() - m.ago * HOUR }))

/** Mayor diferencia de borde (y de ancho) entre las filas para cada selector. */
const spread = (page: Page, row: string, cells: string[], edge: "left" | "right") =>
  page.evaluate(({ row, cells, edge }) => cells.map((sel) => {
    const xs = Array.from(document.querySelectorAll(row)).map((r) => r.querySelector(sel)!.getBoundingClientRect()[edge])
    return Math.round(Math.max(...xs) - Math.min(...xs))
  }), { row, cells, edge })

test.describe("REQ-RF-C10-09 Alineación de componentes", () => {
  test("Inicio, Ranking y Desafíos: columnas firmes con nombres y cifras de distinto largo", async ({ page, mockApi, evidence, errorLog }) => {
    const desktop = test.info().project.name === "desktop"
    mockApi("/api/stats/recent-matches", { matches: recent })
    mockApi("/api/estadisticas/coincidencias", {
      ...coincidencias,
      leaderboard: [{ alias: "InvocadorLargo16", duelos: 14, wins: 12, winPct: 86 }, { alias: "Ana", duelos: 2, wins: 0, winPct: 0 }],
      duels: [{ aliasA: "InvocadorLargo16", aliasB: "Ana", winsA: 12, winsB: 2, sameTeamCount: 1 }],
      recentMatches: [{ matchId: "LA2_9", gameStartTimestamp: Date.now(), duration: 1800, sameTeam: false, players: recent.slice(0, 2) }],
    })
    await page.goto("/")
    await expect(page.locator(".sg-recent-item")).toHaveCount(3)
    for (const width of desktop ? [1920, 1440, 1100, 1024, 901, 768] : [412, 320]) {
      await page.setViewportSize({ width, height: 900 })
      // Un nombre de 16 caracteres se lee entero (a 320 px se abrevia con puntos suspensivos).
      if (width > 320) expect(await page.locator(".sg-recent-alias").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length), `${width}px`).toBe(0)
      for (const edge of ["left", "right"] as const) {
        expect(await spread(page, ".sg-recent-item", ['[class^="sg-pill-"]'], edge), `${edge} ${width}px`).toEqual([0])
      }
      expect(await spread(page, ".sg-recent-item", [".sg-recent-time"], "right")).toEqual([0])
      expect(await page.evaluate(() => Array.from(document.querySelectorAll(".sg-recent-item")).filter((r) => r.scrollWidth > r.clientWidth).length), `${width}px`).toBe(0)
    }
    await evidence("inicio")

    if (desktop) {
      await page.setViewportSize({ width: 1440, height: 900 })
      // Encabezado y cifras comparten el borde derecho.
      const edges = (table: string) => page.evaluate((sel) => {
        const t = document.querySelector(sel)!
        const text = (el: Element) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().right }
        const heads = Array.from(t.querySelectorAll("thead th"))
        return heads.flatMap((h, i) => h.classList.contains("num")
          ? [Math.max(...Array.from(t.querySelectorAll("tbody tr")).map((r) => Math.abs(text(r.children[i]) - text(h))))]
          : [])
      }, table)
      for (const [path, table, columns] of [["/", ".sg-mini-table", 3], ["/ranking", ".participants-table", 4]] as const) {
        await page.goto(path)
        await expect(page.locator(`${table} tbody tr`)).toHaveCount(5)
        const diffs = await edges(table)
        expect(diffs).toHaveLength(columns)
        expect(Math.max(...diffs)).toBeLessThanOrEqual(3)
      }
    } else await page.goto("/ranking")
    await evidence("ranking")

    await page.goto("/stats")
    await expect(page.locator(".recent-match-player")).toHaveCount(2)
    expect(await spread(page, ".recent-match-player", ['[class^="sg-pill-"]', ".recent-match-player-kda"], "left")).toEqual([0, 0])
    expect(await spread(page, ".duel-leaderboard-row", [".duel-leaderboard-bar-wrap"], "right")).toEqual([0])
    const card = (await page.locator(".duel-card").boundingBox())!
    const score = (await page.locator(".duel-score").boundingBox())!
    expect(Math.abs(score.x + score.width / 2 - card.x - card.width / 2)).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await evidence("desafios")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
