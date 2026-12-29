import type { Route } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import { playerProfile } from "./fixtures/mock-data"
import { buildPlayerUrl } from "@/utils/playerUrl"
import { evaluateMatch, type ScorePlayer } from "@/lib/soloScore"
import type { MatchSummary, MatchTeamMember } from "@/types/MatchSummary"

const PROFILE = buildPlayerUrl("MockAlfa", "E2E")
const TOTAL = 31
const BASE_TS = Date.parse("2026-12-20T23:00:00-03:00")

const CHAMPIONS = ["Garen", "Amumu", "Ahri", "Jinx", "Thresh", "Darius", "LeeSin", "Zed", "Caitlyn", "Lulu"]
const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]
/** Nota real sobre diez jugadores ficticios; el propio es el Mid azul. Sin CS ni visión (partida antigua): sin evaluación. */
const REMAKE = 4 // Riot lo informa con win = true
const durationOf = (i: number) => (i === REMAKE ? 86 : 1800)
function evaluate(i: number, full: boolean) {
  const players = Array.from({ length: 10 }, (_, k): ScorePlayer => ({
    teamId: k < 5 ? 100 : 200, role: ROLES[k % 5], kills: 6, deaths: 6, assists: 6, cs: 170, damageToChampions: 14000, visionScore: 30 + k,
  }))
  players[2] = { ...players[2], kills: i, deaths: 2, assists: 5, cs: full ? 192 : null, damageToChampions: 19500, visionScore: full ? 18 : null }
  const results = evaluateMatch(players, durationOf(i), i % 2 === 0 ? 200 : 100)
  const participants = players.map((p, k): MatchTeamMember => {
    const { status, score, position, tied, distinctions } = results[k]
    return {
      championName: CHAMPIONS[k], teamId: p.teamId, name: k === 2 ? "MockAlfa" : `Invocador Largo ${k}`, isOwn: k === 2,
      kills: p.kills, deaths: p.deaths, assists: p.assists, cs: p.cs, status, score, position, tied, distinctions,
    }
  })
  return { performance: results[2], participants }
}

function match(i: number): MatchSummary {
  const full = i % 2 === 0 // pares: ingesta ampliada; impares: partida antigua sin esos datos
  return {
    matchId: `LA2_HIST_${String(i).padStart(2, "0")}`,
    win: i % 2 === 0,
    championName: "Ahri",
    kills: i, deaths: 2, assists: 5,
    duration: durationOf(i), teamPosition: "MIDDLE", totalMinionsKilled: 180,
    // Inventario real con huecos: 3 objetos + 3 espacios vacíos.
    item0: 3089, item1: 0, item2: 3020, item3: 0, item4: 6655, item5: 0,
    neutralMinionsKilled: full ? 12 : null, damageToChampions: 19500, damageToChampionsEstimated: !full,
    damageTotal: full ? 152000 : null, damageTaken: full ? 24000 : null, maxDamageToChampions: full ? 39000 : null, maxDamageTaken: full ? 32000 : null,
    wardsPlaced: full ? 0 : null, wardsKilled: full ? 3 : null, visionScore: full ? 18 : null, ...evaluate(i, full),
    killParticipation: 0.5, damagePerMinute: 650, keystoneId: null,
    gameStartTimestamp: BASE_TS - i * 3_600_000,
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

  test("Resumen muestra 3; Ver todas abre Historial y pagina de 10 en 10 sin duplicados", async ({ page, evidence, errorLog }) => {
    await page.goto(PROFILE)
    await expect(page.getByTestId("match-card")).toHaveCount(3)

    await page.getByTestId("ver-todas-partidas").click()
    await expect(page.getByRole("button", { name: "Historial" })).toHaveClass(/active/)
    const history = page.getByTestId("match-history")
    await expect(history.getByTestId("match-card")).toHaveCount(10)
    await expect(history.getByTestId("match-history-count")).toHaveText("1–10 de 31 partidas")
    await evidence("historial-pagina-1")

    const readIds = () => history.getByTestId("match-card").evaluateAll((els) => els.map((e) => e.getAttribute("data-match-id")))
    const pages = history.getByTestId("match-history-pages")
    await expect(pages.getByRole("button", { name: "Anterior" })).toBeDisabled()
    const ids = await readIds()
    // Cambiar de página no mueve la pantalla ni el paginador, tampoco en la última (1 partida).
    const next = pages.getByRole("button", { name: "Siguiente" })
    await next.scrollIntoViewIfNeeded()
    const position = async () => ({ scroll: await page.evaluate(() => Math.round(window.scrollY)), y: Math.round((await next.boundingBox())!.y), x: Math.round((await next.boundingBox())!.x) })
    const before = await position()
    for (const [range, count] of [["11–20", 10], ["21–30", 10], ["31–31", 1]] as const) {
      await pages.getByRole("button", { name: "Siguiente" }).click()
      await expect(history.getByTestId("match-history-count")).toHaveText(`${range} de 31 partidas`)
      await expect(history.getByTestId("match-card")).toHaveCount(count)
      ids.push(...(await readIds()))
      await page.waitForTimeout(400) // margen para un desplazamiento suave
      const after = await position()
      expect([after.scroll, after.x], range).toEqual([before.scroll, before.x])
      expect(Math.abs(after.y - before.y), range).toBeLessThanOrEqual(1) // redondeo de subpíxeles
    }
    await expect(pages.getByRole("button", { name: "Siguiente" })).toBeDisabled()
    await expect(pages.getByRole("button", { name: "Página 4" })).toHaveAttribute("aria-current", "page")
    expect(ids).toEqual(ALL.map((m) => m.matchId)) // todas, sin repetir, de la más reciente a la más antigua
    await pages.getByRole("button", { name: "Página 1", exact: true }).click()
    await expect(history.getByTestId("match-history-count")).toHaveText("1–10 de 31 partidas")
    await evidence("historial-completo")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("Ranking muestra 5 y enlaza a la pestaña Historial del perfil", async ({ page, evidence, errorLog }) => {
    await page.goto("/ranking")
    await page.locator(".participants-table tbody tr", { hasText: "MockAlfa" }).first().locator("td").nth(1).click()
    const ranking = page.getByTestId("ranking-match-history")
    await expect(ranking.getByTestId("match-card")).toHaveCount(5)
    await evidence("ranking-ultimas-5")
    await ranking.getByRole("link", { name: "Ver historial completo (31 partidas)" }).click()
    await expect(page).toHaveURL(/\/player\/MockAlfa~E2E\?tab=historial$/)
    await expect(page.getByRole("button", { name: "Historial" })).toHaveClass(/active/)
    await expect(page.getByTestId("match-history").getByTestId("match-card")).toHaveCount(10)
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

    /** Comparativa del detalle abierto: textos por fila y geometría de las dos tablas. */
    const compare = async (scope: ReturnType<typeof page.locator>) => {
      const detail = scope.getByTestId("match-detail")
      const rows = detail.getByTestId("team-player")
      await expect(rows).toHaveCount(10)
      const own = detail.locator(".tt-row.is-me")
      await expect(own).toHaveCount(1)
      const { score, position } = ALL[0].performance
      await expect(own.getByRole("cell").nth(1)).toHaveText("192")
      await expect(own.getByRole("cell").nth(2)).toHaveText(score!.toFixed(1))
      await expect(own.getByRole("cell").nth(3)).toHaveText(`${position}.º`)
      await expect(detail.locator(".mc-badge--mvp")).toHaveCount(ALL[0].participants.filter((p) => p.distinctions.includes("MVP")).length)
      await expect(detail.getByTestId("team-table-red").locator(".mc-badge--ace")).toHaveCount(1)
      const blue = (await detail.getByTestId("team-table-blue").boundingBox())!
      const red = (await detail.getByTestId("team-table-red").boundingBox())!
      if (page.viewportSize()!.width >= 1024) {
        expect(Math.abs(blue.y - red.y) + Math.abs(blue.width - red.width) + Math.abs(blue.height - red.height)).toBeLessThan(1)
        expect(red.x).toBeGreaterThan(blue.x + blue.width)
      } else expect(red.y).toBeGreaterThan(blue.y + blue.height)
      // Ninguna celda se corta ni se sale de su columna (el nombre sí se abrevia).
      expect(await detail.locator(".team-table [role=cell]").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length)).toBe(0)
      return (await rows.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim())
    }

    await page.goto("/ranking")
    await page.locator(".participants-table tbody tr", { hasText: "MockAlfa" }).first().locator("td").nth(1).click()
    const ranking = page.getByTestId("ranking-match-history")
    await expect(ranking.getByTestId("match-card")).toHaveCount(5)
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

    await ranking.getByTestId("match-card").first().getByRole("button", { name: "Ver detalle de la partida" }).click()
    const comparison = await compare(ranking)
    await ranking.getByTestId("match-detail").scrollIntoViewIfNeeded()
    await evidence("comparativa-ranking")

    await page.goto(PROFILE)
    await expect(page.getByTestId("match-card").first()).toBeVisible()
    await expect(page.getByTestId("match-card")).toHaveCount(3)
    expect(await read(page.locator("body"), 0)).toEqual(nueva)
    expect(await read(page.locator("body"), 1)).toEqual(antigua)
    await noOverflow()
    await page.getByTestId("match-card").first().click()
    await expect(page.getByTestId("match-detail")).toContainText("152.000")
    expect(await compare(page.locator("body"))).toEqual(comparison)
    await evidence("unificado-resumen")

    await page.getByTestId("ver-todas-partidas").click()
    const history = page.getByTestId("match-history")
    await expect(history.getByTestId("match-card")).toHaveCount(10)
    expect(await read(history, 0)).toEqual(nueva)
    expect(await read(history, 1)).toEqual(antigua)
    const remake = history.getByTestId("match-card").nth(REMAKE)
    await expect(remake).toHaveClass(/remake/)
    await expect(remake.locator(".mc-id")).toContainText("Remake")
    await expect(remake).not.toContainText(/Victoria|Derrota/)
    await noOverflow()
    await evidence("unificado-historial")
    await history.getByTestId("match-card").first().getByRole("button", { name: "Ver detalle de la partida" }).click()
    expect(await compare(history)).toEqual(comparison)
    // Partida antigua: sin estadísticas de los demás no se inventan notas ni posiciones.
    await history.getByTestId("match-card").first().getByRole("button", { name: "Ocultar detalle de la partida" }).click()
    await history.getByTestId("match-card").nth(1).getByRole("button", { name: "Ver detalle de la partida" }).click()
    await expect(history.locator(".tt-row.is-me [role=cell]").nth(2)).toHaveText("—")
    await expect(history.locator(".tt-row.is-me [role=cell]").nth(3)).toHaveText("—")
    expect(relevantErrors(errorLog)).toEqual([])
  })
})

test.describe("REQ-RF-C10-09 Alineación del historial", () => {
  test("las columnas coinciden entre partidas con distinto resultado y cifras", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/player", { ...playerProfile, matches: ALL.slice(0, 5).map((m) => ({ ...m, item6: 3340 })) })
    await page.route("**/api/player/matches?**", fulfillMatches)
    await page.goto(PROFILE)
    const widths = test.info().project.name === "desktop" ? [1920, 1440, 1100, 768] : [412, 320]
    for (const tab of ["resumen", "historial"]) {
      if (tab === "historial") await page.getByTestId("ver-todas-partidas").click()
      await expect(page.getByTestId("match-card").nth(2)).toBeVisible()
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        const m = await page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll('[data-testid="match-card"]'))
          const spread = (sel: string) => {
            const xs = cards.map((c) => c.querySelector(sel)!.getBoundingClientRect().left)
            return Math.max(...xs) - Math.min(...xs)
          }
          const pills = cards.map((c) => c.querySelector(".mc-id .mc-sub > :first-child")!).filter((p) => /^(Victoria|Derrota|Remake)$/.test(p.textContent!)).map((p) => p.getBoundingClientRect().width)
          const overlaps = cards.filter((c) => {
            const id = c.querySelector(".mc-id-text .mc-sub > :last-child")!.getBoundingClientRect(), kda = c.querySelector(".mc-kda")!.getBoundingClientRect()
            const kp = document.createRange()
            kp.selectNodeContents(c.querySelector(".mc-kda .mc-sub")!)
            const cs = c.querySelector(".mc-cs")!.getBoundingClientRect(), r = kp.getBoundingClientRect()
            return (id.right > kda.left && id.bottom > kda.top && id.top < kda.bottom) || (r.right > cs.left && r.bottom > cs.top && r.top < cs.bottom)
          }).length
          return { spread: Object.fromEntries([".mc-kda", ".mc-cs", ".mc-items", ".mc-toggle"].map((s) => [s, spread(s)])), pills: Math.max(...pills) - Math.min(...pills), overlaps, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }
        })
        const where = `${tab} ${width}px`
        for (const [sel, v] of Object.entries(m.spread)) expect(v, `${where} ${sel}`).toBeLessThanOrEqual(1)
        expect(m.pills, where).toBeLessThanOrEqual(1)
        expect(m.overlaps, where).toBe(0)
        expect(m.overflow, where).toBeLessThanOrEqual(0)
      }
      await page.setViewportSize({ width: widths[1], height: 900 })
      await evidence(`columnas-${tab}`)
    }
    expect(relevantErrors(errorLog)).toEqual([])
  })
})
