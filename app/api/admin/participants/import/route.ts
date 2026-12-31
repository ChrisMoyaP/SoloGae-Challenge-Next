import { createHash } from "node:crypto"
import { revalidateTag } from "next/cache"
import { NextRequest, NextResponse } from "next/server"
import sql from "@/lib/db"
import { getAdminImportSecret, isBearerAuthorized } from "@/lib/adminAuth"
import { invalidateServerCache, mapWithConcurrency } from "@/lib/serverCache"
import { PRE_START_POOL_TAG } from "@/lib/ops/pool"
import { accountRouteHost } from "@/constants/regions"
import {
  analyzeParticipantCsv,
  applyRiotVerification,
  canonicalImportPayload,
  MAX_IMPORT_BYTES,
  MAX_RIOT_VERIFY_ROWS,
  summarizeRows,
  utf8ByteLength,
  type RiotLookupOutcome,
} from "@/lib/participantImport"
import type {
  ExistingParticipantKey,
  ImportCommitError,
  ImportCommitResponse,
  ImportMode,
  ImportPreviewResponse,
  ImportRow,
} from "@/types/ParticipantImport"

// RF-04 — Importación masiva de participantes desde CSV (solo administración).
// POST { csv, mode: "preview" | "commit", verifyRiot?, confirm?, importId? }
// RF-62: requiere Authorization: Bearer <ADMIN_IMPORT_SECRET>, un secreto EXCLUSIVO de esta
// operación (no se acepta SNAPSHOT_SECRET/CRON_SECRET). Falla cerrado (401) si no está
// configurado o es débil: la importación web queda bloqueada por defecto.
// El rate limit (bucket admin) lo aplica middleware.ts.

/** El JSON escapa el CSV: se admite algo de holgura sobre el tamaño del archivo. */
const MAX_BODY_BYTES = MAX_IMPORT_BYTES * 2 + 4096
const RIOT_VERIFY_CONCURRENCY = 2
const INSERT_CONCURRENCY = 4
const NO_STORE = { "Cache-Control": "no-store" }

interface ParsedBody {
  csv: string
  mode: ImportMode
  verifyRiot: boolean
  confirm: boolean
  importId: string | null
}

interface ExistingRow {
  game_name: string
  tag_line: string
  puuid: string | null
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE })
}

function parseBody(raw: unknown): ParsedBody | string {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return "Cuerpo de la solicitud inválido."
  const body = raw as Record<string, unknown>
  if (typeof body.csv !== "string") return "Falta el contenido CSV («csv»)."
  if (body.mode !== "preview" && body.mode !== "commit") return "«mode» debe ser «preview» o «commit»."
  if (body.verifyRiot !== undefined && typeof body.verifyRiot !== "boolean") return "«verifyRiot» debe ser booleano."
  if (body.confirm !== undefined && typeof body.confirm !== "boolean") return "«confirm» debe ser booleano."
  if (body.importId !== undefined && (typeof body.importId !== "string" || !/^[a-f0-9]{64}$/.test(body.importId))) {
    return "«importId» no es válido."
  }
  return {
    csv: body.csv,
    mode: body.mode,
    verifyRiot: body.verifyRiot === true,
    confirm: body.confirm === true,
    importId: typeof body.importId === "string" ? body.importId : null,
  }
}

function computeImportId(rows: ImportRow[], verifyRiot: boolean): string {
  return createHash("sha256").update(canonicalImportPayload(rows, verifyRiot)).digest("hex")
}

async function loadExisting(): Promise<ExistingParticipantKey[]> {
  const rows = (await sql`
    SELECT LOWER(game_name) AS game_name, LOWER(tag_line) AS tag_line, puuid
    FROM participants
  `) as ExistingRow[]
  return rows.map((r) => ({ gameName: r.game_name, tagLine: r.tag_line, puuid: r.puuid }))
}

async function hasRegionColumn(): Promise<boolean> {
  const rows = (await sql`
    SELECT 1 AS present
    FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'participants' AND column_name = 'region'
    LIMIT 1
  `) as { present: number }[]
  return rows.length > 0
}

/** account-v1 por Riot ID. Nunca devuelve ni registra el cuerpo de error de Riot. */
async function lookupAccount(row: ImportRow): Promise<RiotLookupOutcome> {
  if (!row.region) return { kind: "error" }
  const url =
    `${accountRouteHost(row.region)}/riot/account/v1/accounts/by-riot-id/` +
    `${encodeURIComponent(row.gameName)}/${encodeURIComponent(row.tagLine)}`
  try {
    const res = await fetch(url, {
      headers: { "X-Riot-Token": process.env.RIOT_API_KEY ?? "" },
      cache: "no-store",
    })
    if (res.status === 404) return { kind: "not_found" }
    if (!res.ok) {
      console.error(`[admin/import] account-v1 respondió ${res.status} (línea ${row.line}).`)
      return { kind: "error" }
    }
    const data = (await res.json()) as { puuid?: unknown }
    return typeof data.puuid === "string" && data.puuid ? { kind: "found", puuid: data.puuid } : { kind: "error" }
  } catch {
    console.error(`[admin/import] Fallo de red al verificar la línea ${row.line}.`)
    return { kind: "error" }
  }
}

/** Verifica las filas válidas; ante el primer error no-404 deja de llamar a Riot. */
async function verifyRows(
  rows: ImportRow[],
  existing: ExistingParticipantKey[],
): Promise<{ rows: ImportRow[]; interrupted: boolean }> {
  const candidates = rows.filter((r) => r.status === "valid")
  let aborted = false
  const results = await mapWithConcurrency(candidates, RIOT_VERIFY_CONCURRENCY, async (row) => {
    if (aborted) return [row.line, { kind: "skipped" }] as const
    const outcome = await lookupAccount(row)
    if (outcome.kind === "error") aborted = true
    return [row.line, outcome] as const
  })
  const outcomes = new Map<number, RiotLookupOutcome>(results)
  const existingPuuids = new Set(existing.map((p) => p.puuid).filter((p): p is string => !!p))
  return { rows: applyRiotVerification(rows, outcomes, existingPuuids), interrupted: aborted }
}

/**
 * Ciclo 8/9: guarda solo el enlace genérico `stream_url` (la columna histórica `twitch_username` se
 * elimina en el ciclo 9; las lecturas obtienen el usuario de Twitch desde el enlace). Sin la migración
 * 2027-02-c8-stream-url.sql (columna inexistente, 42703) inserta como antes, en `twitch_username`.
 */
async function insertParticipant(row: ImportRow): Promise<unknown> {
  try {
    return await sql`
      INSERT INTO participants (game_name, tag_line, alias, stream_url, active, region, puuid)
      VALUES (${row.gameName}, ${row.tagLine}, ${row.alias}, ${row.streamUrl}, ${row.active}, ${row.region}, ${row.puuid})
      ON CONFLICT DO NOTHING
      RETURNING id
    `
  } catch (error) {
    if ((error as { code?: string })?.code !== "42703") throw error
    return await sql`
      INSERT INTO participants (game_name, tag_line, alias, twitch_username, active, region, puuid)
      VALUES (${row.gameName}, ${row.tagLine}, ${row.alias}, ${row.twitchUsername}, ${row.active}, ${row.region}, ${row.puuid})
      ON CONFLICT DO NOTHING
      RETURNING id
    `
  }
}

export async function POST(req: NextRequest) {
  if (!isBearerAuthorized(req, [getAdminImportSecret()])) {
    return jsonError("No autorizado.", 401)
  }

  const rawText = await req.text()
  if (utf8ByteLength(rawText) > MAX_BODY_BYTES) {
    return jsonError(`El archivo supera el tamaño máximo de ${Math.round(MAX_IMPORT_BYTES / 1024)} KB.`, 400)
  }
  let raw: unknown
  try {
    raw = JSON.parse(rawText)
  } catch {
    return jsonError("El cuerpo debe ser JSON válido.", 400)
  }
  const body = parseBody(raw)
  if (typeof body === "string") return jsonError(body, 400)

  if (body.mode === "commit") {
    if (!body.confirm) return jsonError("Debes confirmar la importación («confirm»: true).", 400)
    if (!body.importId) return jsonError("Falta «importId»: previsualiza el archivo antes de confirmar.", 400)
  }

  try {
    // La vista previa funciona aunque la migración RF-02 no esté aplicada; la confirmación no.
    if (body.mode === "commit" && !(await hasRegionColumn())) {
      return jsonError(
        "La columna «region» no existe en la tabla participants. Aplica primero la migración " +
          "scripts/sql/2026-12-rf02-participants-region.sql (o GET /api/setup) y vuelve a intentarlo.",
        409,
      )
    }

    const existing = await loadExisting()
    const analysis = analyzeParticipantCsv(body.csv, existing)
    if (!analysis.ok) return jsonError(analysis.error, 400)

    let rows = analysis.rows
    const warnings = [...analysis.warnings]
    if (body.verifyRiot) {
      const toVerify = rows.filter((r) => r.status === "valid").length
      if (toVerify > MAX_RIOT_VERIFY_ROWS) {
        return jsonError(
          `La verificación en Riot admite como máximo ${MAX_RIOT_VERIFY_ROWS} filas válidas por solicitud ` +
            `(hay ${toVerify}). Divide el archivo o desactiva la verificación.`,
          400,
        )
      }
      if (!process.env.RIOT_API_KEY) {
        console.error("[admin/import] RIOT_API_KEY no configurada: no se puede verificar en Riot.")
        return jsonError("La verificación en Riot no está disponible en este momento.", 503)
      }
      const verification = await verifyRows(rows, existing)
      rows = verification.rows
      if (verification.interrupted) {
        warnings.push("La verificación en Riot se interrumpió por un error; las filas afectadas quedaron como inválidas.")
      }
    }

    const summary = summarizeRows(rows)
    const importId = computeImportId(rows, body.verifyRiot)

    if (body.mode === "preview") {
      const response: ImportPreviewResponse = {
        mode: "preview",
        importId,
        rows,
        summary,
        warnings,
        verifiedRiot: body.verifyRiot,
      }
      return NextResponse.json(response, { headers: NO_STORE })
    }

    if (importId !== body.importId) {
      return jsonError(
        "Los datos cambiaron desde la previsualización (archivo, base de datos o verificación en Riot). " +
          "Vuelve a previsualizar antes de confirmar.",
        409,
      )
    }

    // Una sentencia por fila (el fallo de una no aborta las demás), con concurrencia acotada
    // para no exceder el tiempo de la función con 500 filas (RF-64, auditoría).
    // ON CONFLICT sin columnas: cubre UNIQUE (game_name, tag_line) y el índice único sin
    // mayúsculas de scripts/sql/2026-12-rf64-indexes.sql. Repetir la importación es inocuo.
    const outcomes = await mapWithConcurrency(
      rows.filter((r) => r.status === "valid"),
      INSERT_CONCURRENCY,
      async (row): Promise<"imported" | "skipped" | ImportCommitError> => {
        try {
          const inserted = (await insertParticipant(row)) as { id: string }[]
          return inserted.length > 0 ? "imported" : "skipped"
        } catch (error) {
          console.error(`[admin/import] Error al insertar la línea ${row.line}:`, error instanceof Error ? error.name : "desconocido")
          return { line: row.line, riotId: row.riotId, message: "No se pudo guardar esta fila." }
        }
      },
    )
    const imported = outcomes.filter((o) => o === "imported").length
    const skipped = outcomes.filter((o) => o === "skipped").length
    const errors = outcomes.filter((o): o is ImportCommitError => typeof o === "object")
    // Los nuevos participantes deben verse sin esperar el TTL de las cachés de API.
    if (imported > 0) {
      invalidateServerCache("api:")
      revalidateTag(PRE_START_POOL_TAG)
    }

    const response: ImportCommitResponse = {
      mode: "commit",
      imported,
      skipped,
      rejected: rows.length - summary.valid,
      errors,
      summary,
      warnings,
    }
    return NextResponse.json(response, { headers: NO_STORE })
  } catch (error) {
    console.error("[admin/import] Error interno:", error instanceof Error ? error.name : "desconocido")
    return jsonError("Error interno al procesar la importación.", 500)
  }
}
