import { test, expect, relevantErrors } from "./fixtures/test"
import { buildPlayerUrl } from "@/utils/playerUrl"

/**
 * RF-28 / RF-27 / RF-56 — Auditoría responsive de las páginas públicas.
 * Se ejecuta solo en el proyecto "desktop" y fija cada resolución manualmente
 * (evita duplicar la matriz con el proyecto mobile). Capturas en
 * evidencias/capturas/RF-28/<ancho>x<alto>/.
 */
const RESOLUTIONS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
]

const PAGES = [
  { name: "inicio", path: "/" },
  { name: "ranking", path: "/ranking" },
  { name: "desafios", path: "/stats" },
  { name: "premios", path: "/premios" },
  { name: "perfil", path: buildPlayerUrl("MockAlfa", "E2E") },
  { name: "reglamento", path: "/reglamento" },
  { name: "terminos", path: "/terminos-y-condiciones" },
  { name: "privacidad", path: "/politica-de-privacidad" },
  { name: "importador", path: "/admin/importar-participantes" },
  { name: "no-encontrado", path: "/pagina-inexistente-e2e" },
]

test.describe("REQ-RF-28 revisión responsive", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "La matriz de resoluciones se ejecuta una sola vez")
  })

  for (const vp of RESOLUTIONS) {
    test(`sin desbordamiento horizontal a ${vp.width}x${vp.height}`, async ({ page, errorLog }, testInfo) => {
      test.setTimeout(180_000)
      await page.setViewportSize(vp)
      const problems: string[] = []
      for (const p of PAGES) {
        await page.goto(p.path)
        await page.locator("footer").first().waitFor({ state: "attached" })
        await page.waitForLoadState("networkidle")
        const overflow = await page.evaluate(() => {
          const doc = document.documentElement
          const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
            .filter((el) => {
              const r = el.getBoundingClientRect()
              if (r.width === 0 || r.right <= window.innerWidth + 1) return false
              // Contenido dentro de un contenedor con scroll horizontal propio es válido.
              for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
                const ox = getComputedStyle(a).overflowX
                if (ox === "auto" || ox === "scroll" || ox === "hidden") return false
              }
              return true
            })
            .slice(0, 3)
            .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`)
          return { scrollWidth: doc.scrollWidth, innerWidth: window.innerWidth, offenders }
        })
        if (overflow.scrollWidth > overflow.innerWidth + 1) {
          problems.push(`${p.name}: scrollWidth ${overflow.scrollWidth} > ${overflow.innerWidth} (${overflow.offenders.join(", ")})`)
        }
        const file = testInfo.outputPath(`${p.name}.png`)
        const dir = `evidencias/capturas/RF-28/${vp.width}x${vp.height}`
        await page.screenshot({ path: `${dir}/${p.name}.png`, fullPage: true, animations: "disabled" })
        void file
      }
      expect(problems, "páginas con desbordamiento horizontal").toEqual([])
      expect(errorLog.pageErrors).toEqual([])
      expect(relevantErrors(errorLog).filter((e) => !/404|Not Found/i.test(e))).toEqual([])
    })
  }
})
