// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react"
import ParticipantImport from "./index"
import type { ImportCommitResponse, ImportPreviewResponse } from "@/types/ParticipantImport"

const PREVIEW: ImportPreviewResponse = {
  mode: "preview",
  importId: "a".repeat(64),
  verifiedRiot: false,
  warnings: ["Columna «x» no reconocida: se ignora."],
  summary: { total: 2, valid: 1, duplicates: 0, existing: 0, invalid: 1 },
  rows: [
    {
      line: 2, riotId: "Uno#LAS", gameName: "Uno", tagLine: "LAS", alias: "Jugador Uno", region: "LA2",
      regionInput: "LAS", streamUrl: null, streamPlatform: null, twitchUsername: null, cuentaPrincipal: "si", active: true, puuid: null,
      status: "valid", errors: [],
    },
    {
      line: 3, riotId: "Dos#LAS", gameName: "Dos", tagLine: "LAS", alias: "Dos", region: null,
      regionInput: "MARTE", streamUrl: null, streamPlatform: null, twitchUsername: null, cuentaPrincipal: null, active: true, puuid: null,
      status: "invalid", errors: [{ field: "region", message: "Región «MARTE» no válida." }],
    },
  ],
}

const COMMIT: ImportCommitResponse = {
  mode: "commit", imported: 1, skipped: 0, rejected: 1, errors: [], summary: PREVIEW.summary, warnings: [],
}

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }))
}

describe("ParticipantImport", () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("previsualiza, exige confirmación y muestra el resultado sin guardar la clave", async () => {
    const fetchMock = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { mode: string }
      return body.mode === "preview" ? json(PREVIEW) : json(COMMIT)
    })
    vi.stubGlobal("fetch", fetchMock)
    const setItem = vi.spyOn(Storage.prototype, "setItem")

    render(<ParticipantImport />)
    fireEvent.change(screen.getByLabelText("Clave de importación"), { target: { value: "clave-ficticia" } })
    fireEvent.change(screen.getByLabelText("O pega el contenido del CSV"), {
      target: { value: "riot_id,alias,region\nUno#LAS,Jugador Uno,LAS" },
    })
    fireEvent.click(screen.getByRole("button", { name: "Previsualizar" }))

    expect(await screen.findByText("Uno#LAS")).toBeTruthy()
    expect(screen.getByText("Región «MARTE» no válida.")).toBeTruthy()
    expect(screen.getByText("Inválida")).toBeTruthy()
    const [, previewInit] = fetchMock.mock.calls[0]
    expect((previewInit?.headers as Record<string, string>).Authorization).toBe("Bearer clave-ficticia")

    const confirmBtn = screen.getByRole("button", { name: "Confirmar importación (1)" }) as HTMLButtonElement
    expect(confirmBtn.disabled).toBe(true)
    fireEvent.click(screen.getByLabelText(/quiero importar las 1 filas válidas/))
    expect(confirmBtn.disabled).toBe(false)
    fireEvent.click(confirmBtn)

    await waitFor(() => expect(screen.getByText("Importación finalizada")).toBeTruthy())
    const commitBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as Record<string, unknown>
    expect(commitBody).toMatchObject({ mode: "commit", confirm: true, importId: PREVIEW.importId })
    expect(setItem).not.toHaveBeenCalled()
  })

  it("muestra el error del servidor y el mensaje de 401", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json({ error: "Encabezado inválido. Falta alias." }, 400)))
    render(<ParticipantImport />)
    fireEvent.click(screen.getByRole("button", { name: "Previsualizar" }))
    expect((await screen.findByRole("alert")).textContent).toMatch(/clave de importación/)

    fireEvent.change(screen.getByLabelText("Clave de importación"), { target: { value: "x" } })
    fireEvent.change(screen.getByLabelText("O pega el contenido del CSV"), { target: { value: "nombre\nAna" } })
    fireEvent.click(screen.getByRole("button", { name: "Previsualizar" }))
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Encabezado inválido/))

    vi.stubGlobal("fetch", vi.fn(() => json({ error: "No autorizado." }, 401)))
    fireEvent.click(screen.getByRole("button", { name: "Previsualizar" }))
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Clave de importación incorrecta/))
  })
})
