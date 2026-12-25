import type { Page } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"
import type { LiveStream, TwitchLiveResponse } from "../../src/types/TwitchLive"
import { playerProfile } from "./fixtures/mock-data"
import { buildPlayerUrl } from "@/utils/playerUrl"

/**
 * Ciclo 8 — Multistream (RF-MS-01…16). Los reproductores oficiales de Twitch, Kick y YouTube se
 * sustituyen por páginas locales (sin llamadas reales). Escenarios de 0, 1, 2 y 4 transmisiones con
 * plataformas mezcladas.
 */
const PLATFORMS = ["twitch", "kick", "youtube", "twitch"] as const

function stream(i: number): LiveStream {
  const platform = PLATFORMS[i % PLATFORMS.length]
  const channel = platform === "youtube" ? `@canal_ms_${i + 1}` : `canal_ms_${i + 1}`
  const url = platform === "twitch" ? `https://www.twitch.tv/${channel}` : platform === "kick" ? `https://kick.com/${channel}` : `https://www.youtube.com/${channel}`
  return {
    key: `${platform}:${channel}`, platform, username: channel, channelUrl: url, videoId: platform === "youtube" ? `vid${i + 1}` : null,
    alias: `Directo ${i + 1}`, gameName: `Directo${i + 1}`, tagLine: "E2E", thumbnailUrl: "", title: `Transmisión de prueba ${i + 1}`,
    viewers: platform === "kick" ? null : 900 - i * 100, startedAt: null, avatarUrl: null,
  }
}

const live = (n: number, extra: Partial<TwitchLiveResponse> = {}): TwitchLiveResponse => ({
  status: "ok", checkedAt: Date.parse("2026-11-29T21:00:00-03:00"), streamers: Array.from({ length: n }, (_, i) => stream(i)), ...extra,
})

/**
 * Sustituto del script oficial `Twitch.Player` (embed/v1.js): crea el iframe del reproductor y registra
 * las llamadas de audio (setMuted/getMuted/setVolume) en `window.__twitchCalls`.
 */
const TWITCH_EMBED_STUB = `
window.__twitchCalls = [];
window.Twitch = { Player: function (id, o) {
  var f = document.createElement("iframe");
  f.src = "https://player.twitch.tv/?channel=" + o.channel + "&parent=" + o.parent[0] + "&muted=" + o.muted;
  document.getElementById(id).appendChild(f);
  var muted = o.muted, volume = 0;
  this.setMuted = function (m) { muted = m; window.__twitchCalls.push(["setMuted", o.channel, m]); };
  this.getMuted = function () { return muted; };
  this.setVolume = function (v) { volume = v; window.__twitchCalls.push(["setVolume", o.channel, v]); };
  this.getVolume = function () { return volume; };
  this.addEventListener = function (e, cb) { if (e === "ready") setTimeout(cb, 0); };
} };
window.Twitch.Player.READY = "ready";`

/** Reproductores oficiales sustituidos; cuenta las cargas para detectar recargas. */
async function stubPlayers(page: Page) {
  const loads: string[] = []
  await page.route("https://player.twitch.tv/js/embed/v1.js", (route) => route.fulfill({ contentType: "text/javascript", body: TWITCH_EMBED_STUB }))
  for (const pattern of ["https://player.twitch.tv/?**", "https://player.kick.com/**", "https://www.youtube-nocookie.com/**"]) {
    await page.route(pattern, (route) => {
      loads.push(route.request().url())
      return route.fulfill({ contentType: "text/html", body: "<!doctype html><body style='margin:0;background:#18181b;color:#fff;font:600 16px system-ui;display:grid;place-items:center;height:100vh'>Reproductor simulado</body>" })
    })
  }
  return loads
}

const root = (page: Page) => page.getByTestId("multistream")
const cells = (page: Page) => page.locator(".ms-cell")

type Box = { x: number; y: number; width: number; height: number }
/** Espera a que terminen las transiciones de posición de los reproductores. */
const settle = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"))
const frameBoxes = async (page: Page, keys: string[]) => (await settle(page), Promise.all(keys.map(async (k) => (await page.locator(`.ms-cell[data-key='${k}'] .ms-frame`).boundingBox())!)))
const near = (a: number, b: number, tol = 2) => Math.abs(a - b) <= tol
const centerX = (bs: Box[]) => (Math.min(...bs.map((b) => b.x)) + Math.max(...bs.map((b) => b.x + b.width))) / 2

async function markFrames(page: Page) {
  await page.locator(".ms-iframe").evaluateAll((els) => els.forEach((el) => el.setAttribute("data-marca", el.getAttribute("data-channel") ?? "")))
}
async function marks(page: Page) {
  return page.locator(".ms-iframe").evaluateAll((els) => els.map((el) => el.getAttribute("data-marca")))
}

async function noOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

test.describe("REQ-RF-MS-01 Multistream", () => {
  test("cero transmisiones: televisor durmiendo y mensaje de 'nadie en directo'", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", live(0))
    await page.goto("/multistream")
    await expect(root(page)).toHaveAttribute("data-state", "empty")
    await expect(page.getByRole("img", { name: "Televisor durmiendo" })).toBeVisible()
    await expect(page.getByText("No hay participantes en directo")).toBeVisible()
    await expect(page.getByTestId("ms-picker")).toBeDisabled()
    await expect(page.locator("iframe")).toHaveCount(0)
    await noOverflow(page)
    await evidence("multistream-0")
  })

  test("una transmisión ocupa todo el espacio disponible, en 16:9 y sin recortes", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", live(1))
    await stubPlayers(page)
    await page.goto("/multistream")
    await expect(root(page)).toHaveAttribute("data-layout", "single")
    await expect(cells(page)).toHaveCount(1)
    const stage = (await page.locator(".ms-stage").boundingBox())!
    const frame = (await page.locator(".ms-frame").boundingBox())!
    expect(Math.abs(frame.width / frame.height - 16 / 9)).toBeLessThan(0.03)
    // Toca el ancho o el alto del escenario (lo que limite primero).
    expect(Math.min(Math.abs(frame.width - stage.width), Math.abs(frame.height - stage.height))).toBeLessThanOrEqual(3)
    for (const l of ["grid", "side", "bottom"]) {
      await page.getByTestId(`ms-layout-${l}`).click()
      await expect(root(page)).toHaveAttribute("data-layout", "single")
    }
    await noOverflow(page)
    await evidence("multistream-1")
  })

  test("dos plataformas: cambiar de distribución y de principal no recarga los reproductores", async ({ page, mockApi, evidence, errorLog }) => {
    mockApi("/api/twitch/live", live(2))
    const loads = await stubPlayers(page)
    await page.goto("/multistream")
    await expect(cells(page)).toHaveCount(2)
    await expect(page.locator(".ms-cell[data-platform='twitch'] iframe")).toHaveAttribute("src", /player\.twitch\.tv/)
    await expect(page.locator(".ms-cell[data-platform='kick'] iframe")).toHaveAttribute("src", /player\.kick\.com\/canal_ms_2\?muted=true/)
    await expect.poll(() => loads.length).toBe(2)
    await markFrames(page)

    for (const l of ["grid", "bottom", "side"] as const) {
      await page.getByTestId(`ms-layout-${l}`).click()
      await expect(page.getByTestId(`ms-layout-${l}`)).toHaveAttribute("aria-pressed", "true")
      await expect(root(page)).toHaveAttribute("data-layout", l)
    }
    await page.getByRole("button", { name: "Hacer principal a Directo 2" }).click()
    await expect(page.locator(".ms-cell[data-key='kick:canal_ms_2']")).toHaveAttribute("data-primary", "true")
    expect(await marks(page)).toEqual(["canal_ms_1", "canal_ms_2"])
    expect(loads).toHaveLength(2)
    await noOverflow(page)
    await evidence("multistream-2-plataformas")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("cuatro transmisiones mezcladas: las tres distribuciones respetan el principal", async ({ page, mockApi, evidence }) => {
    const desktop = test.info().project.name === "desktop"
    mockApi("/api/twitch/live", live(4))
    await stubPlayers(page)
    await page.goto("/multistream?principal=youtube:@canal_ms_3")
    await expect(cells(page)).toHaveCount(4)
    await expect(page.getByTestId("ms-picker")).toContainText("4/4")
    const primary = page.locator(".ms-cell[data-key='youtube:@canal_ms_3']")
    await expect(primary).toHaveAttribute("data-primary", "true")
    await expect(primary.locator("iframe")).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/vid3\?.*mute=1/)

    const box = async (key: string) => (await settle(page), await page.locator(`.ms-cell[data-key='${key}'] .ms-frame`).boundingBox())!
    const others = ["twitch:canal_ms_1", "kick:canal_ms_2", "twitch:canal_ms_4"]

    await page.getByTestId("ms-layout-grid").click()
    const sizes = await Promise.all(["youtube:@canal_ms_3", ...others].map(box))
    for (const b of sizes) expect(Math.abs(b.width - sizes[0].width)).toBeLessThanOrEqual(2)
    await evidence("multistream-4-cuadricula")

    await page.getByTestId("ms-layout-side").click()
    if (desktop) {
      const p = await box("youtube:@canal_ms_3")
      for (const k of others) {
        const o = await box(k)
        expect(o.x).toBeGreaterThan(p.x + p.width - 2) // columna derecha
        // Ciclo 9: los secundarios no bajan del mínimo de Twitch (400×300 en 16:9 → 534 px); siguen más chicos.
        expect(o.width).toBeLessThan(p.width)
        expect(o.width).toBeGreaterThanOrEqual(533)
        expect(o.height).toBeGreaterThanOrEqual(299)
      }
    }
    await evidence("multistream-4-lateral")

    await page.getByTestId("ms-layout-bottom").click()
    const p = await box("youtube:@canal_ms_3")
    for (const k of others) {
      const o = await box(k)
      expect(o.y).toBeGreaterThan(p.y + p.height - 2) // franja inferior
      // Escritorio: más chicos que el principal; móvil (ciclo 9): una columna, todos a todo el ancho.
      if (desktop) expect(o.width).toBeLessThan(p.width)
      else expect(Math.abs(o.width - p.width)).toBeLessThanOrEqual(2)
    }
    await noOverflow(page)
    await evidence("multistream-4-inferior")
  })

  test("selector unificado: lista mezclada, desmarcar libera el reproductor y sin selección hay otro mensaje", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", live(4))
    const loads = await stubPlayers(page)
    await page.goto("/multistream")
    await expect(cells(page)).toHaveCount(4)
    await markFrames(page)
    await page.getByTestId("ms-picker").click()
    const panel = page.getByRole("group", { name: "Participantes en directo" })
    await expect(panel.getByRole("checkbox")).toHaveCount(4)
    await expect(panel.getByRole("img", { name: "Kick" })).toHaveCount(1)
    await expect(panel.getByRole("img", { name: "YouTube" })).toHaveCount(1)
    await expect(panel.getByRole("img", { name: "Twitch" })).toHaveCount(2)
    await evidence("multistream-selector")

    await page.getByTestId("ms-pick-kick:canal_ms_2").uncheck()
    await expect(cells(page)).toHaveCount(3)
    await expect(page.getByTestId("ms-picker")).toContainText("3/4")
    expect(await marks(page)).toEqual(["canal_ms_1", "@canal_ms_3", "canal_ms_4"])
    expect(loads).toHaveLength(4)

    for (const key of ["twitch:canal_ms_1", "youtube:@canal_ms_3", "twitch:canal_ms_4"]) await page.getByTestId(`ms-pick-${key}`).uncheck()
    await page.keyboard.press("Escape")
    await expect(root(page)).toHaveAttribute("data-state", "none-selected")
    await expect(page.getByText("No hay transmisiones seleccionadas")).toBeVisible()
    await expect(page.getByRole("img", { name: "Televisor durmiendo" })).toBeVisible()
    await expect(page.locator("iframe")).toHaveCount(0)
    await evidence("multistream-sin-seleccion")
  })

  test("actualización en vivo: la que termina sale y la nueva aparece sin cargarse", async ({ page, mockApi, evidence, errorLog }) => {
    await page.clock.install()
    mockApi("/api/twitch/live", live(2))
    await stubPlayers(page)
    await page.goto("/multistream")
    await expect(cells(page)).toHaveCount(2)
    mockApi("/api/twitch/live", { ...live(3), streamers: [stream(1), stream(2)] }) // termina la 1, aparece la 3
    await page.clock.runFor(95_000)
    await expect(cells(page)).toHaveCount(1)
    await expect(page.locator(".ms-cell[data-key='kick:canal_ms_2']")).toBeVisible()
    await expect(page.getByTestId("ms-picker")).toContainText("1/2")
    await expect(root(page)).toHaveAttribute("data-layout", "single")
    await page.getByTestId("ms-picker").click()
    await expect(page.getByTestId("ms-pick-youtube:@canal_ms_3")).not.toBeChecked()
    await evidence("multistream-actualizacion")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("error de una plataforma: aviso y las demás siguen visibles", async ({ page, mockApi }) => {
    mockApi("/api/twitch/live", live(2, { platforms: { twitch: "ok", kick: "ok", youtube: "error" } }))
    await stubPlayers(page)
    await page.goto("/multistream")
    await expect(page.getByText("No se pudo comprobar YouTube")).toBeVisible()
    await expect(cells(page)).toHaveCount(2)
  })

  test("audio: inicia silenciado; YouTube por su API y Twitch con setMuted/setVolume; Kick usa su control nativo", async ({ page, mockApi }) => {
    mockApi("/api/twitch/live", live(3))
    await stubPlayers(page)
    await page.goto("/multistream")
    await expect(page.locator(".ms-cell[data-platform='twitch'] iframe")).toHaveAttribute("src", /muted=true/)
    const audio = page.getByRole("button", { name: "Activar audio de Directo 3" })
    await expect(audio).toHaveAttribute("aria-pressed", "false")
    await audio.click()
    await expect(page.getByRole("button", { name: "Silenciar Directo 3" })).toHaveAttribute("aria-pressed", "true")

    // Twitch (API JavaScript oficial): activar audio llama setMuted(false) y fija un volumen audible.
    await page.getByRole("button", { name: "Activar audio de Directo 1" }).click()
    await expect(page.getByRole("button", { name: "Silenciar Directo 1" })).toHaveAttribute("aria-pressed", "true")
    expect(await page.evaluate(() => (window as unknown as { __twitchCalls: unknown[] }).__twitchCalls)).toEqual([["setMuted", "canal_ms_1", false], ["setVolume", "canal_ms_1", 0.5]])
    await page.getByRole("button", { name: "Silenciar Directo 1" }).click()
    await expect(page.getByRole("button", { name: "Activar audio de Directo 1" })).toBeVisible()
    // Solo el reproductor elegido: YouTube sigue con audio y Kick no tiene control externo.
    await expect(page.getByRole("button", { name: "Silenciar Directo 3" })).toBeVisible()
    await expect(page.getByRole("button", { name: /audio de Directo 2/ })).toHaveCount(0)
  })

  test("OBS-03: dos transmisiones en cuadrícula quedan lado a lado en escritorio y apiladas en móvil", async ({ page, mockApi, evidence }) => {
    const desktop = test.info().project.name === "desktop"
    mockApi("/api/twitch/live", live(2))
    await stubPlayers(page)
    await page.goto("/multistream")
    await expect(cells(page)).toHaveCount(2)
    await page.getByTestId("ms-layout-grid").click()
    await expect(root(page)).toHaveAttribute("data-layout", "grid")
    const [a, b] = await frameBoxes(page, ["twitch:canal_ms_1", "kick:canal_ms_2"])
    expect(near(a.width, b.width)).toBe(true)
    if (desktop) {
      expect(near(a.y, b.y)).toBe(true) // misma fila
      const stage = (await page.locator(".ms-stage").boundingBox())!
      expect(b.x + b.width - a.x).toBeGreaterThan(stage.width - 20) // ocupan todo el ancho
    } else {
      expect(b.y).toBeGreaterThan(a.y + a.height - 1) // móvil: uno bajo el otro
    }
    await noOverflow(page)
    await evidence("multistream-2-cuadricula")
  })

  test("tres transmisiones: cuadrícula 2 + 1 centrada, lateral agrupado arriba y franja inferior centrada", async ({ page, mockApi, evidence }) => {
    const desktop = test.info().project.name === "desktop"
    mockApi("/api/twitch/live", live(3))
    await stubPlayers(page)
    await page.goto("/multistream")
    await expect(cells(page)).toHaveCount(3)
    const keys = ["twitch:canal_ms_1", "kick:canal_ms_2", "youtube:@canal_ms_3"]
    const stage = (await page.locator(".ms-stage").boundingBox())!
    const mid = stage.x + stage.width / 2

    await page.getByTestId("ms-layout-grid").click()
    await expect(root(page)).toHaveAttribute("data-layout", "grid")
    let [a, b, c] = await frameBoxes(page, keys)
    expect(near(a.width, b.width) && near(a.width, c.width)).toBe(true)
    if (desktop) {
      expect(near(a.y, b.y)).toBe(true) // dos arriba
      expect(c.y - (a.y + a.height)).toBeLessThanOrEqual(14) // separación pequeña, sin huecos
    }
    expect(near(c.x + c.width / 2, mid)).toBe(true) // el de abajo, centrado
    await noOverflow(page)
    await evidence("multistream-3-cuadricula")

    await page.getByTestId("ms-layout-side").click()
    ;[a, b, c] = await frameBoxes(page, keys)
    if (desktop) {
      expect(near(b.y, a.y)).toBe(true) // primer secundario alineado con el principal
      expect(c.y - (b.y + b.height)).toBeGreaterThanOrEqual(6)
      expect(c.y - (b.y + b.height)).toBeLessThanOrEqual(14) // consecutivos, gap pequeño
      expect(near(b.width, c.width)).toBe(true)
    }
    await evidence("multistream-3-lateral")

    await page.getByTestId("ms-layout-bottom").click()
    ;[a, b, c] = await frameBoxes(page, keys)
    expect(b.y - (a.y + a.height)).toBeLessThanOrEqual(14)
    if (desktop) {
      expect(near(b.y, c.y)).toBe(true)
      expect(c.x - (b.x + b.width)).toBeLessThanOrEqual(14) // juntos, no en los extremos
    } else {
      // Móvil (ciclo 9, mínimos de Twitch): una sola columna, uno bajo el otro.
      expect(c.y - (b.y + b.height)).toBeLessThanOrEqual(14)
    }
    expect(near(centerX([b, c]), mid)).toBe(true) // franja centrada
    expect(near(b.width, c.width)).toBe(true)
    await noOverflow(page)
    await evidence("multistream-3-inferior")
  })

  test("seis transmisiones y límite de 9: el décimo intento avisa y la lista no se limita", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", live(11))
    await stubPlayers(page)
    await page.goto("/multistream")
    await expect(cells(page)).toHaveCount(4)
    await page.getByTestId("ms-picker").click()
    const panel = page.getByRole("group", { name: "Participantes en directo" })
    await expect(panel.getByRole("checkbox")).toHaveCount(11) // todos los participantes en la lista
    for (const i of [5, 6]) await page.getByTestId(`ms-pick-${stream(i - 1).key}`).check()
    await page.keyboard.press("Escape")
    await expect(cells(page)).toHaveCount(6)
    for (const l of ["grid", "side", "bottom"]) {
      await page.getByTestId(`ms-layout-${l}`).click()
      await noOverflow(page)
      await evidence(`multistream-6-${l}`)
    }

    await page.getByTestId("ms-picker").click()
    for (const i of [7, 8, 9]) await page.getByTestId(`ms-pick-${stream(i - 1).key}`).check()
    await expect(cells(page)).toHaveCount(9)
    await page.getByTestId(`ms-pick-${stream(9).key}`).click({ force: true })
    const limit = page.getByTestId("ms-limit")
    await expect(limit).toHaveAttribute("role", "alert")
    await expect(limit).toHaveText("Máximo 9 transmisiones simultáneas. Quita una para agregar otra.")
    await expect(cells(page)).toHaveCount(9)
    await expect(page.getByTestId(`ms-pick-${stream(9).key}`)).not.toBeChecked()
    await evidence("multistream-limite-9")
    // Al liberar uno, se puede agregar otro.
    await page.getByTestId(`ms-pick-${stream(0).key}`).uncheck()
    await page.getByTestId(`ms-pick-${stream(9).key}`).check()
    await expect(cells(page)).toHaveCount(9)
    await expect(limit).not.toHaveAttribute("role", "alert")
  })

  test("una y dos transmisiones: capturas de referencia de las distribuciones", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", live(2))
    await stubPlayers(page)
    await page.goto("/multistream")
    await expect(cells(page)).toHaveCount(2)
    for (const l of ["grid", "side", "bottom"]) {
      await page.getByTestId(`ms-layout-${l}`).click()
      const [a, b] = await frameBoxes(page, ["twitch:canal_ms_1", "kick:canal_ms_2"])
      expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false) // sin superposición
      await noOverflow(page)
      await evidence(`multistream-2-${l}`)
    }
  })

  test("desde Inicio: «Modo Cine» abre Multistream con el stream visto como principal y «Volver» regresa", async ({ page, mockApi, evidence }) => {
    mockApi("/api/twitch/live", live(4))
    await stubPlayers(page)
    await page.goto("/")
    await page.locator(".hs-item", { hasText: "Directo 2" }).click()
    await page.getByTestId("hs-cinema-mode").click()
    await expect(page).toHaveURL(/\/multistream\?principal=kick%3Acanal_ms_2$/)
    await expect(page.locator(".ms-cell[data-key='kick:canal_ms_2']")).toHaveAttribute("data-primary", "true")
    await evidence("multistream-desde-inicio")
    await page.getByTestId("ms-back").click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByTestId("home-streams")).toHaveAttribute("data-state", "live")
  })
})

test.describe("REQ-RF-MS-14 perfil del participante multiplataforma", () => {
  for (const [platform, streamUrl] of [["Kick", "https://kick.com/canal_ms_2"], ["YouTube", "https://www.youtube.com/@canal_ms_3"]] as const) {
    test(`${platform}: insignia «En vivo», enlace al canal y creador de contenido`, async ({ page, mockApi, evidence }) => {
      mockApi("/api/player", { ...playerProfile, twitchUsername: null, streamUrl })
      mockApi("/api/twitch/live", live(3))
      await page.goto(buildPlayerUrl("MockAlfa", "E2E"))
      const badge = page.getByTestId("profile-live-badge")
      await expect(badge).toHaveAttribute("data-online", "true")
      await expect(badge).toContainText(`EN VIVO · ${platform}`)
      await expect(badge).toHaveAttribute("href", streamUrl)
      await expect(page.getByText("Creador de contenido")).toBeVisible()
      await evidence(`perfil-${platform.toLowerCase()}`)
    })
  }

  test("fuera de directo muestra el enlace al canal; sin enlace no hay insignia ni chip", async ({ page, mockApi }) => {
    mockApi("/api/player", { ...playerProfile, twitchUsername: "legado_tw", streamUrl: null })
    mockApi("/api/twitch/live", live(0))
    await page.goto(buildPlayerUrl("MockAlfa", "E2E"))
    const badge = page.getByTestId("profile-live-badge")
    await expect(badge).toHaveAttribute("data-online", "false")
    await expect(badge).toHaveText("twitch.tv/legado_tw")
    await expect(badge).toHaveAttribute("href", "https://www.twitch.tv/legado_tw")

    mockApi("/api/player", { ...playerProfile, twitchUsername: null, streamUrl: null })
    await page.reload()
    await expect(page.getByText("Jugador activo")).toBeVisible()
    await expect(page.getByTestId("profile-live-badge")).toHaveCount(0)
    await expect(page.getByText("Creador de contenido")).toHaveCount(0)
  })
})

test.describe("REQ-C8-MULTISTREAM Footer al final de la página", () => {
  for (const n of [0, 1, 2, 4]) {
    test(`con ${n} transmisiones el footer queda abajo, sin huecos ni superposición`, async ({ page, mockApi, evidence }) => {
      if (test.info().project.name === "desktop") await page.setViewportSize({ width: 2513, height: 1352 })
      await stubPlayers(page)
      await mockApi("/api/twitch/live", live(n))
      await page.goto("/multistream")
      await expect(cells(page)).toHaveCount(n)
      await settle(page)
      const m = await page.evaluate(() => {
        const footer = document.querySelector("footer.sg-footer")!.getBoundingClientRect()
        const content = document.querySelector("[data-testid='multistream']")!.getBoundingClientRect()
        return { bottom: footer.bottom + scrollY, top: footer.top, contentBottom: content.bottom, doc: document.documentElement.scrollHeight, overflowX: document.documentElement.scrollWidth > innerWidth }
      })
      expect(near(m.bottom, m.doc), JSON.stringify(m)).toBe(true)
      expect(m.top).toBeGreaterThanOrEqual(m.contentBottom)
      expect(m.overflowX).toBe(false)
      await evidence(`footer-${n}-streams`)
    })
  }
})
