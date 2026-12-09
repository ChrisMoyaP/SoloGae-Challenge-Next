import type { Page, Route } from "@playwright/test"
import { test, expect, relevantErrors } from "./fixtures/test"

/**
 * RF-104 — Formulario de contacto. Las respuestas de /api/contact se simulan en el navegador:
 * ninguna prueba E2E envía correos (el servidor de pruebas tampoco tiene CONTACT_* configurado).
 */

type PostReply = { status: number; body: unknown }

/** Simula GET (disponibilidad) y POST (envío) de /api/contact. Devuelve los cuerpos POST recibidos. */
async function mockContact(page: Page, enabled: boolean, post: PostReply | ((n: number) => PostReply) = { status: 200, body: { status: "sent" } }) {
  const received: unknown[] = []
  await page.route("**/api/contact", async (route: Route) => {
    const req = route.request()
    if (req.method() === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ enabled }) })
    }
    received.push(req.postDataJSON())
    const reply = typeof post === "function" ? post(received.length) : post
    return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) })
  })
  return received
}

async function fillValid(page: Page) {
  await page.getByLabel("Correo electrónico").fill("jugador@example.com")
  await page.getByLabel("Motivo de la consulta").selectOption("inscripcion")
  await page.getByLabel("Mensaje").fill("Quiero saber cómo inscribirme en SoloGae 2.")
  await page.getByLabel(/He leído la/).check()
}

test.describe("REQ-RF-104 Formulario de contacto", () => {
  test("diseño, combobox con los 9 motivos y contador", async ({ page, evidence, errorLog }) => {
    await mockContact(page, true)
    await page.goto("/contacto")
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Contacto")
    await expect(page.getByText("¿Tienes alguna duda sobre SoloGae? Envíanos tu consulta a través del siguiente formulario.")).toBeVisible()

    const select = page.getByRole("combobox", { name: "Motivo de la consulta" })
    await expect(select.locator("option:not([disabled])")).toHaveText([
      "Consultas generales", "Inscripción al torneo", "Pagos y premios", "Reglamento del torneo", "Problemas técnicos",
      "Reportar a un participante", "Privacidad y datos personales", "Sugerencias", "Otros",
    ])
    // Sin campos innecesarios.
    for (const label of [/nombre/i, /tel[eé]fono/i, /rut/i, /direcci[oó]n/i, /riot id/i]) {
      await expect(page.getByLabel(label)).toHaveCount(0)
    }
    await expect(page.getByTestId("contact-form").getByRole("link", { name: "política de privacidad" })).toHaveAttribute("href", "/politica-de-privacidad")

    await page.getByLabel("Mensaje").fill("Hola mundo")
    await expect(page.getByTestId("contact-counter")).toHaveText("10 / 2.000")
    await evidence("contacto-disponible")

    // Evidencia del combobox desplegado: la lista nativa no se puede capturar en headless,
    // así que se muestra expandida (size) solo para la captura.
    await select.evaluate((el: HTMLSelectElement) => { el.size = 10 })
    await evidence("contacto-combobox-desplegado")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("formulario centrado bajo el encabezado, sin espacio vacío lateral", async ({ page, evidence }) => {
    await mockContact(page, true)
    await page.goto("/contacto")
    const form = await page.getByTestId("contact-form").boundingBox()
    const banner = await page.locator(".sg-ranking-banner").boundingBox()
    expect(form && banner).toBeTruthy()
    if (!form || !banner) return
    const leftGap = form.x - banner.x
    const rightGap = banner.x + banner.width - (form.x + form.width)
    // Centrado (±2 px) y nunca más ancho que el encabezado; en móvil ocupa todo el ancho.
    expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(2)
    expect(form.width).toBeLessThanOrEqual(Math.min(720, banner.width) + 1)
    if (banner.width <= 720) expect(leftGap).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await evidence("formulario-centrado")
  })

  test("campos inválidos: errores accesibles y sin envío", async ({ page, evidence, errorLog }) => {
    const received = await mockContact(page, true)
    await page.goto("/contacto")
    await page.getByLabel("Correo electrónico").fill("correo-invalido")
    await page.getByLabel("Mensaje").fill("corto")
    await page.getByRole("button", { name: "Enviar consulta" }).click()

    await expect(page.getByText("Ingresa un correo electrónico válido.")).toBeVisible()
    await expect(page.getByText("Selecciona el motivo de la consulta.")).toBeVisible()
    await expect(page.getByText("El mensaje debe tener al menos 10 caracteres.")).toBeVisible()
    await expect(page.getByText("Debes indicar que leíste la política de privacidad.")).toBeVisible()
    await expect(page.getByLabel("Correo electrónico")).toHaveAttribute("aria-invalid", "true")
    await expect(page.getByLabel("Correo electrónico")).toBeFocused()
    expect(received).toHaveLength(0)
    await evidence("contacto-errores")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("envío exitoso simulado con el honeypot vacío", async ({ page, evidence, errorLog }) => {
    const received = await mockContact(page, true)
    await page.goto("/contacto")
    await fillValid(page)
    await page.getByRole("button", { name: "Enviar consulta" }).click()
    await expect(page.getByTestId("contact-success")).toContainText("Recibimos tu consulta")
    // El correo ingresado no se vuelve a mostrar en pantalla.
    await expect(page.locator("main")).not.toContainText("jugador@example.com")
    expect(received).toEqual([{ email: "jugador@example.com", reason: "inscripcion", message: "Quiero saber cómo inscribirme en SoloGae 2.", privacyAccepted: true, website: "" }])
    await evidence("contacto-enviado")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("muestra 'Enviando…' y evita el doble envío", async ({ page }) => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => { release = r })
    let posts = 0
    await page.route("**/api/contact", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true } })
      posts++
      await gate
      return route.fulfill({ json: { status: "sent" } })
    })
    await page.goto("/contacto")
    await fillValid(page)
    const button = page.getByRole("button", { name: "Enviar consulta" })
    await button.click()
    await expect(page.getByRole("button", { name: "Enviando…" })).toBeDisabled()
    await page.getByRole("button", { name: "Enviando…" }).click({ force: true })
    release()
    await expect(page.getByTestId("contact-success")).toBeVisible()
    expect(posts).toBe(1)
  })

  for (const [name, reply, text] of [
    ["error del proveedor", { status: 502, body: { status: "error" } }, "No pudimos enviar tu consulta"],
    ["límite de solicitudes", { status: 429, body: { status: "rate_limited", retryAfter: 60 } }, "Has enviado demasiadas consultas"],
    ["consulta duplicada", { status: 409, body: { status: "duplicate" } }, "Ya recibimos esta misma consulta"],
    ["servicio no disponible al enviar", { status: 503, body: { status: "unavailable" } }, "El formulario de contacto estará disponible próximamente."],
  ] as const) {
    test(`estado: ${name} (no muestra éxito)`, async ({ page, evidence, errorLog }) => {
      await mockContact(page, true, reply)
      await page.goto("/contacto")
      await fillValid(page)
      await page.getByRole("button", { name: "Enviar consulta" }).click()
      await expect(page.getByText(text)).toBeVisible()
      await expect(page.getByTestId("contact-success")).toHaveCount(0)
      // Los datos se conservan para reintentar.
      await expect(page.getByLabel("Correo electrónico")).toHaveValue("jugador@example.com")
      await evidence(`contacto-${name.replaceAll(" ", "-")}`)
      expect(relevantErrors(errorLog).filter((e) => !/status of (429|409|502|503)/.test(e))).toEqual([])
    })
  }

  test("sin configuración: diseño visible, envío deshabilitado y aviso", async ({ page, evidence, errorLog }) => {
    // Mock por defecto del fixture: { enabled: false }, igual que el servidor sin CONTACT_*.
    await page.goto("/contacto")
    await expect(page.getByTestId("contact-unavailable")).toHaveText("El formulario de contacto estará disponible próximamente.")
    await expect(page.getByLabel("Correo electrónico")).toBeVisible()
    await expect(page.getByLabel("Correo electrónico")).toBeDisabled()
    await expect(page.getByRole("button", { name: "Enviar consulta" })).toBeDisabled()
    await evidence("contacto-servicio-deshabilitado")
    expect(relevantErrors(errorLog)).toEqual([])
  })

  test("?motivo=privacidad preselecciona el motivo", async ({ page }) => {
    await mockContact(page, true)
    await page.goto("/contacto?motivo=privacidad")
    await expect(page.getByLabel("Motivo de la consulta")).toHaveValue("privacidad")
    await page.goto("/contacto?motivo=no-existe")
    await expect(page.getByLabel("Motivo de la consulta")).toHaveValue("")
  })

  test("el servidor de pruebas real responde 'no disponible' sin configuración (sin envíos)", async ({ request }) => {
    // Petición directa al servidor Next de pruebas (no pasa por los mocks del navegador).
    const get = await request.get("/api/contact")
    expect(await get.json()).toEqual({ enabled: false })
    const post = await request.post("/api/contact", {
      data: { email: "jugador@example.com", reason: "general", message: "Mensaje de prueba E2E.", privacyAccepted: true },
    })
    expect(post.status()).toBe(503)
    expect(await post.json()).toEqual({ status: "unavailable" })
  })
})
