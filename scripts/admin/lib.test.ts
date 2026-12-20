import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AdminScriptError, callApi, classifyTarget, connectAdminDb, logResult, parseArgs, readSecret, requireWrite, resolveTarget } from "./lib.mjs"
import { parseSanction, SANCTION_KINDS } from "./sanction.mjs"

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  vi.restoreAllMocks()
})

describe("REQ-RF-C7-09 procedimientos administrativos", () => {
  it("parseArgs: acción, flags con valor y booleanos", () => {
    expect(parseArgs(["freeze", "--target", "http://localhost:3000", "--confirm", "--actor", "Org"])).toEqual({
      action: "freeze", positional: ["freeze"], flags: { target: "http://localhost:3000", confirm: true, actor: "Org" },
    })
  })

  it("destino: local, preview declarado o de rama; cualquier otro es producción", () => {
    expect(classifyTarget("http://localhost:3000").kind).toBe("local")
    expect(classifyTarget("https://sologae-git-feature-x-org.vercel.app").kind).toBe("preview")
    expect(classifyTarget("https://mi-preview.example", { SOLOGAE_PREVIEW_HOSTS: "otro.example, mi-preview.example" }).kind).toBe("preview")
    expect(classifyTarget("https://sologae.vercel.app").kind).toBe("production")
    expect(classifyTarget("https://sologae.cl").kind).toBe("production")
    expect(() => classifyTarget("http://sologae.cl")).toThrow(AdminScriptError)
    expect(() => classifyTarget("no-url")).toThrow(/Destino inválido/)
  })

  it("producción se rechaza salvo --production", () => {
    expect(() => resolveTarget({ target: "https://sologae.cl" }, {})).toThrow(/PRODUCCIÓN/)
    expect(resolveTarget({ target: "https://sologae.cl", production: true }, {}).kind).toBe("production")
    expect(resolveTarget({}, { SOLOGAE_BASE_URL: "http://localhost:3000" }).kind).toBe("local")
    expect(() => resolveTarget({}, {})).toThrow(/Falta el destino/)
  })

  it("escritura: sin --confirm es simulación; con --confirm exige --actor", () => {
    expect(requireWrite({ actor: "Org" })).toEqual({ confirmed: false, actor: "Org" })
    expect(() => requireWrite({ confirm: true })).toThrow(/--actor/)
    expect(() => requireWrite({ confirm: true, actor: "x" })).toThrow(/--actor/)
    expect(requireWrite({ confirm: true, actor: " Organización " })).toEqual({ confirmed: true, actor: "Organización" })
  })

  it("secretos: solo desde el entorno; el mensaje no incluye valores", () => {
    expect(readSecret(["A", "B"], { B: "b".repeat(32) })).toEqual({ name: "B", value: "b".repeat(32) })
    expect(() => readSecret(["A"], { A: "corto" })).toThrow(/Falta el secreto \(A\)/)
  })

  it("callApi envía Bearer y origen manual; no expone el secreto en el resultado", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ status: "success" }), { status: 200 }))
    const res = await callApi({ kind: "local", origin: "http://localhost:3000" }, "/api/jobs/ingest", { method: "POST", body: {}, secret: { name: "S", value: "v".repeat(32) }, fetchImpl })
    expect(res).toEqual({ status: 200, ok: true, data: { status: "success" } })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("http://localhost:3000/api/jobs/ingest")
    expect((init.headers as Record<string, string>)["X-SoloGae-Source"]).toBe("manual")
  })

  it("registro local JSONL sin secretos (rechaza Bearer o cadenas de conexión)", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "sologae-admin-"))
    dirs.push(dir)
    const now = new Date("2027-01-15T03:10:00.000Z")
    logResult({ script: "pool", actor: "Org", status: 200 }, { dir, now })
    expect(readFileSync(path.join(dir, "2027-01.jsonl"), "utf8")).toContain('"script":"pool"')
    expect(() => logResult({ note: "Bearer abc" }, { dir, now })).toThrow(AdminScriptError)
    expect(() => logResult({ note: "postgresql://u:p@h/db" }, { dir, now })).toThrow(AdminScriptError)
  })

  it("BD: --production exige ADMIN_DATABASE_URL", async () => {
    await expect(connectAdminDb({ production: true }, {})).rejects.toThrow(/ADMIN_DATABASE_URL/)
  })

  it("sanciones: validación estricta, nada automático", () => {
    expect(SANCTION_KINDS).toEqual(["warning", "suspension", "prize_forfeit", "disqualification"])
    const ok = parseSanction({ "riot-id": "Ana#LAS", kind: "suspension", reason: "Conducta antideportiva", starts: "2027-01-20T00:00:00-03:00", ends: "2027-01-22T00:00:00-03:00" })
    expect(ok).toMatchObject({ gameName: "Ana", tagLine: "LAS", kind: "suspension", startsAt: "2027-01-20T03:00:00.000Z", endsAt: "2027-01-22T03:00:00.000Z" })
    expect(parseSanction({ "riot-id": "Ana#LAS", kind: "warning", reason: "Aviso formal" })).toMatchObject({ startsAt: null, endsAt: null })
    expect(() => parseSanction({ "riot-id": "Ana", kind: "warning", reason: "Aviso formal" })).toThrow(/riot-id/)
    expect(() => parseSanction({ "riot-id": "Ana#LAS", kind: "ban", reason: "Aviso formal" })).toThrow(/--kind/)
    expect(() => parseSanction({ "riot-id": "Ana#LAS", kind: "warning", reason: "x" })).toThrow(/--reason/)
    expect(() => parseSanction({ "riot-id": "Ana#LAS", kind: "suspension", reason: "Motivo largo" })).toThrow(/--starts y --ends/)
    expect(() => parseSanction({ "riot-id": "Ana#LAS", kind: "suspension", reason: "Motivo largo", starts: "2027-01-20", ends: "2027-01-21T00:00:00Z" })).toThrow(/zona horaria/)
    expect(() => parseSanction({ "riot-id": "Ana#LAS", kind: "suspension", reason: "Motivo largo", starts: "2027-01-22T00:00:00Z", ends: "2027-01-21T00:00:00Z" })).toThrow(/posterior/)
  })
})
