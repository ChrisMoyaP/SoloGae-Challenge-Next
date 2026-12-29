// Genera public/documentos/reglamento-sologae-2.pdf desde scripts/docs/reglamento-pdf.html con Chromium
// (Playwright, ya instalado como dependencia de desarrollo). Uso: `node scripts/docs/build-reglamento-pdf.mjs`.
// Falla si el contenido de alguna página desborda su hoja, para no publicar texto cortado.
import { chromium } from "@playwright/test"
import { fileURLToPath, pathToFileURL } from "node:url"
import path from "node:path"

const here = path.dirname(fileURLToPath(import.meta.url))
const source = path.join(here, "reglamento-pdf.html")
const target = path.resolve(here, "..", "..", "public", "documentos", "reglamento-sologae-2.pdf")

const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.goto(pathToFileURL(source).href)
  const overflow = await page.evaluate(() => {
    const pages = [...document.querySelectorAll(".page")]
    pages.forEach((p, i) => { p.querySelector(".pn").textContent = `${i + 1} / ${pages.length}` })
    return pages
      .map((p, i) => {
        const content = p.querySelector(".content")
        const footer = p.querySelector(".footer")
        const gap = footer.getBoundingClientRect().top - content.getBoundingClientRect().bottom
        return gap < 8 ? i + 1 : null
      })
      .filter((n) => n !== null)
  })
  if (overflow.length > 0) throw new Error(`Contenido desbordado en las páginas: ${overflow.join(", ")}`)
  await page.pdf({ path: target, preferCSSPageSize: true, printBackground: true })
  console.log(`[reglamento-pdf] OK: ${path.relative(process.cwd(), target)}`)
} finally {
  await browser.close()
}
