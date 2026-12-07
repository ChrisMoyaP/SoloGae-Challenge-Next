import { mkdirSync } from "node:fs"
import path from "node:path"
import { expect, open, test } from "./fixture"

/**
 * Tercer ciclo — Evidencias visuales en las seis resoluciones pedidas, sobre el modo simulación.
 * Las capturas van a evidencias/capturas/<RF>/<resolución>/<fase>-<nombre>.png.
 * `CAPTURE_PHASE=antes` se usó una sola vez, antes de los cambios; por defecto la fase es "despues".
 * Solo corre en el proyecto desktop: cada prueba fija su propia resolución.
 */
const RESOLUTIONS = [
  { name: "1920x1080", width: 1920, height: 1080, mobile: false },
  { name: "1440x900", width: 1440, height: 900, mobile: false },
  { name: "1280x720", width: 1280, height: 720, mobile: false },
  { name: "768x1024", width: 768, height: 1024, mobile: true },
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "360x800", width: 360, height: 800, mobile: true },
] as const

const ELEMENT_SHOT_STYLE = ".sg-navbar, .sg-mobile-tabbar, .mockp-badge { visibility: hidden !important; }"

const PHASE = process.env.CAPTURE_PHASE === "antes" ? "antes" : "despues"

test.describe.configure({ mode: "serial" })

test.describe("Tercer ciclo · capturas por resolución", () => {
  test.beforeEach(async ({ sim }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "Cada prueba fija su resolución; basta un proyecto.")
    await sim.reset()
  })

  test.afterEach(async ({ errorLog }) => {
    expect(errorLog.pageErrors, "errores de JavaScript en la página").toEqual([])
  })

  for (const res of RESOLUTIONS) {
    test(`desafíos en ${res.name}`, async ({ page, sim }) => {
      test.setTimeout(300_000)
      await page.setViewportSize({ width: res.width, height: res.height })
      const shot = async (rf: string, name: string, target?: ReturnType<typeof page.locator>) => {
        const dir = path.join("evidencias", "capturas", rf, res.name)
        mkdirSync(dir, { recursive: true })
        const file = path.join(dir, `${PHASE}-${name}.png`)
        // Recorte de tarjeta: se ocultan la barra fija y el indicador del simulador para que no tapen el contenido.
        if (target) await target.screenshot({ path: file, style: ELEMENT_SHOT_STYLE })
        else await page.screenshot({ path: file, fullPage: true })
      }
      const card = (id: string) => page.locator(`[data-category="${id}"]`)

      await sim.scenario("middle")
      await open(page, "/stats")
      await expect(card("specialist").locator(".chl-board li").first()).toBeVisible()
      await shot("RF-93", "desafios-en-curso")
      await shot("RF-90", "especialista", card("specialist"))
      await shot("RF-94", "mejor-racha", card("streak"))
      await shot("RF-94", "mejor-kda", card("kda"))
      await shot("RF-94", "el-constante", card("constant"))
      await shot("RF-95", "perseverancia-antes-ultima-semana", card("perseverance"))

      if (PHASE === "despues") {
        // Tooltip de reglas abierto (teclado en escritorio, toque en móvil).
        const info = card("kda").getByRole("button", { name: /Reglas de Mejor KDA/ })
        await info.scrollIntoViewIfNeeded()
        // Táctil: un clic simula el toque (abre y fija); escritorio: foco con teclado.
        if (res.mobile) await info.click()
        else await info.focus()
        await expect(page.getByRole("tooltip")).toBeVisible()
        await expect(page.getByRole("tooltip")).toContainText("Más de 100 partidas válidas")
        const dir = path.join("evidencias", "capturas", "RF-91", res.name)
        mkdirSync(dir, { recursive: true })
        await page.screenshot({ path: path.join(dir, `${PHASE}-tooltip-mejor-kda.png`) })
        await page.keyboard.press("Escape")
        await expect(page.getByRole("tooltip")).toHaveCount(0)
      }

      await sim.scenario("lastWeek")
      await open(page, "/stats")
      await expect(card("perseverance")).toBeVisible()
      await shot("RF-96", "perseverancia-ultima-semana", card("perseverance"))

      await sim.scenario("finished")
      await open(page, "/stats")
      await expect(card("perseverance")).toBeVisible()
      await shot("RF-96", "perseverancia-final", card("perseverance"))
      await shot("RF-92", "campeon-general-final", card("champion"))
    })
  }
})
