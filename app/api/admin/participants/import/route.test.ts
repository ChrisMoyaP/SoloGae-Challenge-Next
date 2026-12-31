import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { NextRequest } from "next/server"
import type { ImportCommitResponse, ImportPreviewResponse } from "@/types/ParticipantImport"

const sqlMock = vi.fn()
const revalidateMock = vi.fn()
vi.mock("next/cache", () => ({ revalidateTag: (t: string) => revalidateMock(t), unstable_cache: vi.fn() }))
vi.mock("@/lib/db", () => ({
  default: (strings: TemplateStringsArray, ...values: unknown[]) => sqlMock(strings, ...values),
}))

const SECRET = "e2e-mock-admin-import-secret-0123456789"
const URL_IMPORT = "http://localhost/api/admin/participants/import"

const CSV = [
  "riot_id,alias,region,twitch,cuenta_principal,estado",
  "Uno#LAS,Jugador Uno,LAS,@canal_uno,si,activo",
  "Dos#EUW,Jugador Dos,EUW,,no,inactivo",
  "Existente#LAS,Ya Está,LAS,,,",
  "uno#las,Repetido,LAS,,,",
  "Malo,Sin Tag,LAS,,,",
].join("\n")

interface SqlState {
  regionColumn: boolean
  existing: { game_name: string; tag_line: string; puuid: string | null }[]
  insert: (values: unknown[]) => Promise<unknown[]>
}

let state: SqlState

const queryText = (call: unknown[]) => (call[0] as TemplateStringsArray).join("?")
const insertCalls = () => sqlMock.mock.calls.filter((c) => queryText(c).includes("INSERT INTO participants"))

function req(body: unknown, token: string | null = SECRET) {
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (token !== null) headers.authorization = `Bearer ${token}`
  return new NextRequest(URL_IMPORT, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  })
}

async function call(body: unknown, token: string | null = SECRET) {
  const { POST } = await import("./route")
  const res = await POST(req(body, token))
  return { status: res.status, body: (await res.json()) as Record<string, unknown>, headers: res.headers }
}

async function preview(csv = CSV, verifyRiot = false) {
  const res = await call({ csv, mode: "preview", verifyRiot })
  expect(res.status).toBe(200)
  return res.body as unknown as ImportPreviewResponse
}

function riotResponse(status: number, body: unknown) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

describe("POST /api/admin/participants/import", () => {
  beforeEach(() => {
    state = {
      regionColumn: true,
      existing: [{ game_name: "existente", tag_line: "las", puuid: "puuid-existente" }],
      insert: () => Promise.resolve([{ id: "nuevo" }]),
    }
    sqlMock.mockReset()
    sqlMock.mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) => {
      const q = strings.join("?")
      if (q.includes("information_schema.columns")) return Promise.resolve(state.regionColumn ? [{ present: 1 }] : [])
      if (q.includes("INSERT INTO participants")) return state.insert(values)
      if (q.includes("FROM participants")) return Promise.resolve(state.existing)
      return Promise.resolve([])
    })
    vi.stubEnv("ADMIN_IMPORT_SECRET", SECRET)
    vi.stubEnv("SNAPSHOT_SECRET", "e2e-mock-snapshot-secret")
    vi.stubEnv("RIOT_API_KEY", "e2e-mock-riot")
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("red real prohibida en tests"))))
    vi.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("401 sin token, con token incorrecto y si el secreto no está configurado", async () => {
    expect((await call({ csv: CSV, mode: "preview" }, null)).status).toBe(401)
    expect((await call({ csv: CSV, mode: "preview" }, "otro")).status).toBe(401)
    // SNAPSHOT_SECRET (procesos automáticos) ya no autoriza la importación (RF-62).
    expect((await call({ csv: CSV, mode: "preview" }, "e2e-mock-snapshot-secret")).status).toBe(401)
    vi.stubEnv("ADMIN_IMPORT_SECRET", "")
    expect((await call({ csv: CSV, mode: "preview" }, "")).status).toBe(401)
    // Secreto débil (< 32 caracteres) → bloqueado aunque el token coincida.
    vi.stubEnv("ADMIN_IMPORT_SECRET", "debil")
    expect((await call({ csv: CSV, mode: "preview" }, "debil")).status).toBe(401)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it("400 ante cuerpo inválido", async () => {
    expect((await call("no es json")).status).toBe(400)
    expect((await call([1, 2])).status).toBe(400)
    expect((await call({ mode: "preview" })).status).toBe(400)
    expect((await call({ csv: CSV, mode: "borrar" })).status).toBe(400)
    expect((await call({ csv: CSV, mode: "preview", verifyRiot: "si" })).status).toBe(400)
    expect((await call({ csv: CSV, mode: "commit", confirm: "si" })).status).toBe(400)
    expect((await call({ csv: CSV, mode: "commit", confirm: true, importId: "x' OR 1=1" })).status).toBe(400)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it("400 si el archivo supera el tamaño máximo o el encabezado es inválido", async () => {
    const big = await call({ csv: `riot_id,alias,region\n${"a".repeat(205 * 1024)}`, mode: "preview" })
    expect(big.status).toBe(400)
    expect(big.body.error).toMatch(/tamaño máximo/)
    const hugeBody = await call({ csv: "a".repeat(500 * 1024), mode: "preview" })
    expect(hugeBody.status).toBe(400)
    const header = await call({ csv: "nombre\nAna", mode: "preview" })
    expect(header.status).toBe(400)
    expect(header.body.error).toMatch(/Encabezado inválido/)
  })

  it("preview: valida filas, marca existentes y duplicados, sin escribir ni consultar la columna region", async () => {
    const res = await call({ csv: CSV, mode: "preview" })
    expect(res.status).toBe(200)
    expect(res.headers.get("Cache-Control")).toBe("no-store")
    const body = res.body as unknown as ImportPreviewResponse
    expect(body.mode).toBe("preview")
    expect(body.importId).toMatch(/^[a-f0-9]{64}$/)
    expect(body.summary).toEqual({ total: 5, valid: 2, duplicates: 1, existing: 1, invalid: 1 })
    expect(body.rows.map((r) => r.status)).toEqual(["valid", "valid", "already_exists", "duplicate_in_file", "invalid"])
    expect(body.rows[0]).toMatchObject({ line: 2, region: "LA2", twitchUsername: "canal_uno", cuentaPrincipal: "si" })
    expect(body.rows[1]).toMatchObject({ region: "EUW1", active: false })
    expect(body.verifiedRiot).toBe(false)
    expect(insertCalls()).toHaveLength(0)
    expect(sqlMock.mock.calls.some((c) => queryText(c).includes("information_schema"))).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
    // Determinista
    expect((await preview()).importId).toBe(body.importId)
  })

  it("preview funciona aunque la columna region no exista", async () => {
    state.regionColumn = false
    expect((await preview()).summary.valid).toBe(2)
  })

  it("commit exige confirm: true e importId", async () => {
    const { importId } = await preview()
    sqlMock.mockClear()
    const noConfirm = await call({ csv: CSV, mode: "commit", importId })
    expect(noConfirm.status).toBe(400)
    expect(noConfirm.body.error).toMatch(/confirmar/)
    const noId = await call({ csv: CSV, mode: "commit", confirm: true })
    expect(noId.status).toBe(400)
    expect(noId.body.error).toMatch(/importId/)
    expect(sqlMock).not.toHaveBeenCalled()
  })

  it("commit 409 si los datos cambiaron desde la previsualización", async () => {
    const { importId } = await preview()
    const changed = CSV.replace("Jugador Uno", "Jugador Cambiado")
    const res = await call({ csv: changed, mode: "commit", confirm: true, importId })
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/Vuelve a previsualizar/)
    expect(insertCalls()).toHaveLength(0)
  })

  it("commit 409 si la columna region no existe (no ejecuta la migración)", async () => {
    const { importId } = await preview()
    state.regionColumn = false
    const res = await call({ csv: CSV, mode: "commit", confirm: true, importId })
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(/2026-12-rf02-participants-region\.sql/)
    expect(insertCalls()).toHaveLength(0)
    expect(sqlMock.mock.calls.some((c) => /ALTER TABLE/i.test(queryText(c)))).toBe(false)
  })

  it("commit inserta solo filas válidas con ON CONFLICT DO NOTHING y parámetros", async () => {
    const { importId } = await preview()
    const res = await call({ csv: CSV, mode: "commit", confirm: true, importId })
    expect(res.status).toBe(200)
    const body = res.body as unknown as ImportCommitResponse
    expect(body).toMatchObject({ mode: "commit", imported: 2, skipped: 0, rejected: 3, errors: [] })
    expect(revalidateMock).toHaveBeenCalledWith("pre-start-pool")
    const inserts = insertCalls()
    expect(inserts).toHaveLength(2)
    const q = queryText(inserts[0])
    expect(q).toContain("ON CONFLICT DO NOTHING")
    expect(q).toContain("RETURNING id")
    expect(q).not.toContain("Uno")
    // Ciclo 9: solo stream_url (twitch_username se elimina; el usuario de Twitch se obtiene del enlace).
    expect(q).not.toContain("twitch_username")
    expect(inserts[0].slice(1)).toEqual(["Uno", "LAS", "Jugador Uno", "https://www.twitch.tv/canal_uno", true, "LA2", null])
    expect(inserts[1].slice(1)).toEqual(["Dos", "EUW", "Jugador Dos", null, false, "EUW1", null])
  })

  it("commit: conflicto cuenta como omitido y el error de una fila no aborta las demás", async () => {
    const { importId } = await preview()
    state.insert = (values) => {
      if (values[0] === "Uno") return Promise.reject(new Error("fallo con datos internos"))
      return Promise.resolve([]) // ON CONFLICT: no devuelve id
    }
    const res = await call({ csv: CSV, mode: "commit", confirm: true, importId })
    expect(res.status).toBe(200)
    const body = res.body as unknown as ImportCommitResponse
    expect(body.imported).toBe(0)
    expect(body.skipped).toBe(1)
    expect(body.errors).toEqual([{ line: 2, riotId: "Uno#LAS", message: "No se pudo guardar esta fila." }])
    expect(JSON.stringify(body)).not.toContain("datos internos")
    expect(insertCalls()).toHaveLength(2)
  })

  it("500 genérico si falla la lectura de participantes", async () => {
    sqlMock.mockImplementation(() => Promise.reject(new Error("conexión: password=secreta")))
    const res = await call({ csv: CSV, mode: "preview" })
    expect(res.status).toBe(500)
    expect(JSON.stringify(res.body)).not.toContain("secreta")
  })

  describe("verifyRiot", () => {
    const VERIFY_CSV = [
      "riot_id,alias,region",
      "Uno#LAS,Uno,LAS",
      "Dos#EUW,Dos,EUW",
      "Tres#KR1,Tres,KR",
      "Cuatro#LAS,Cuatro,LAS",
      "Cinco#LAS,Cinco,LAS",
      "Seis#NA1,Seis,NA",
    ].join("\n")

    function mockRiot(handler: (url: string) => Response) {
      const fetchMock = vi.fn<typeof fetch>((input) => Promise.resolve(handler(String(input))))
      vi.stubGlobal("fetch", fetchMock)
      return fetchMock
    }

    it("resuelve PUUID en americas/europe/asia y marca no encontrados y PUUID repetidos o existentes", async () => {
      const fetchMock = mockRiot((url) => {
        if (url.includes("/Uno/")) return riotResponse(200, { puuid: "p-uno" })
        if (url.includes("/Dos/")) return riotResponse(200, { puuid: "p-dos" })
        if (url.includes("/Tres/")) return riotResponse(200, { puuid: "p-tres" })
        if (url.includes("/Cuatro/")) return riotResponse(200, { puuid: "p-uno" })
        if (url.includes("/Cinco/")) return riotResponse(200, { puuid: "puuid-existente" })
        return riotResponse(404, { status: { message: "Data not found" } })
      })
      const body = await preview(VERIFY_CSV, true)
      expect(body.verifiedRiot).toBe(true)
      expect(body.rows.map((r) => r.status)).toEqual([
        "valid",
        "valid",
        "valid",
        "duplicate_in_file",
        "already_exists",
        "invalid",
      ])
      expect(body.rows[0].puuid).toBe("p-uno")
      expect(body.rows[5].errors[0].message).toMatch(/no existe en Riot/)

      const urls = fetchMock.mock.calls.map((c) => String(c[0]))
      expect(urls).toContain("https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Uno/LAS")
      expect(urls).toContain("https://europe.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Dos/EUW")
      expect(urls).toContain("https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Tres/KR1")
      const init = fetchMock.mock.calls[0][1] as RequestInit | undefined
      expect((init?.headers as Record<string, string>)["X-Riot-Token"]).toBe("e2e-mock-riot")
      expect(JSON.stringify(body)).not.toContain("e2e-mock-riot")
    })

    it("codifica el Riot ID en la URL", async () => {
      const fetchMock = mockRiot(() => riotResponse(200, { puuid: "p" }))
      await preview("riot_id,alias,region\nAna Bot#LAS,Ana,LAS", true)
      expect(String(fetchMock.mock.calls[0][0])).toBe(
        "https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Ana%20Bot/LAS",
      )
    })

    it("ante un error de Riot deja de consultar y no expone el cuerpo del error", async () => {
      const fetchMock = mockRiot(() => riotResponse(500, "cuerpo-interno-riot"))
      const body = await preview(VERIFY_CSV, true)
      expect(body.summary.invalid).toBe(6)
      expect(body.warnings.join(" ")).toMatch(/interrumpió/)
      expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2)
      expect(JSON.stringify(body)).not.toContain("cuerpo-interno-riot")
    })

    it("fallo de red o respuesta sin puuid se marcan como no verificadas", async () => {
      vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("ECONNRESET"))))
      const network = await preview("riot_id,alias,region\nUno#LAS,Uno,LAS", true)
      expect(network.rows[0].errors[0].message).toMatch(/No se pudo verificar/)
      mockRiot(() => riotResponse(200, {}))
      const empty = await preview("riot_id,alias,region\nUno#LAS,Uno,LAS", true)
      expect(empty.rows[0].status).toBe("invalid")
    })

    it("commit con verificación guarda el PUUID y exige el mismo importId", async () => {
      mockRiot((url) => (url.includes("/Uno/") ? riotResponse(200, { puuid: "p-uno" }) : riotResponse(404, {})))
      const csv = "riot_id,alias,region\nUno#LAS,Uno,LAS\nDos#EUW,Dos,EUW"
      const { importId } = await preview(csv, true)
      // Sin verificación el contenido canónico difiere → 409.
      expect((await call({ csv, mode: "commit", confirm: true, importId })).status).toBe(409)
      const res = await call({ csv, mode: "commit", confirm: true, importId, verifyRiot: true })
      expect(res.status).toBe(200)
      expect(res.body).toMatchObject({ imported: 1, rejected: 1 })
      expect(insertCalls()[0].slice(1)).toEqual(["Uno", "LAS", "Uno", null, true, "LA2", "p-uno"])
    })

    it("503 si falta RIOT_API_KEY y 400 si hay demasiadas filas para verificar", async () => {
      vi.stubEnv("RIOT_API_KEY", "")
      const noKey = await call({ csv: VERIFY_CSV, mode: "preview", verifyRiot: true })
      expect(noKey.status).toBe(503)
      vi.stubEnv("RIOT_API_KEY", "e2e-mock-riot")
      const many = ["riot_id,alias,region", ...Array.from({ length: 51 }, (_, i) => `Jugador${i}#LAS,J${i},LAS`)].join("\n")
      const tooMany = await call({ csv: many, mode: "preview", verifyRiot: true })
      expect(tooMany.status).toBe(400)
      expect(tooMany.body.error).toMatch(/50/)
      expect(fetch).not.toHaveBeenCalled()
    })
  })
})
