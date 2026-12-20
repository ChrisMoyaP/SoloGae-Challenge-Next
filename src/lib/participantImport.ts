/**
 * RF-04 — Importación masiva de participantes desde CSV.
 *
 * Módulo puro (sin red ni base de datos): parsea el CSV (RFC 4180), valida el encabezado y
 * cada fila, y detecta duplicados dentro del archivo y contra los participantes ya
 * registrados. Lo usan tanto la API de administración como la página de importación.
 */
import { parseStreamUrl } from "@/lib/streams/streamUrl"
import { parsePlatform, PLATFORMS, PLATFORM_IDS } from "@/constants/regions"
import type {
  ExistingParticipantKey,
  ImportFieldError,
  ImportRow,
  ImportSummary,
} from "@/types/ParticipantImport"

/** Tamaño máximo del CSV (bytes UTF-8). */
export const MAX_IMPORT_BYTES = 200 * 1024
/** Máximo de filas de datos (sin contar encabezado ni líneas vacías). */
export const MAX_IMPORT_ROWS = 500
/** Máximo de filas válidas que se verifican en Riot por solicitud. */
export const MAX_RIOT_VERIFY_ROWS = 50

export const ALIAS_MAX_LENGTH = 40
export const GAME_NAME_MIN = 3
export const GAME_NAME_MAX = 16

const TAG_LINE_RE = /^[\p{L}\p{N}]{3,5}$/u
const CONTROL_CHARS_RE = /\p{C}/u

export const TEMPLATE_HEADER = "riot_id,alias,region,stream,cuenta_principal,estado"

/** Plantilla descargable (mismo contenido que public/plantillas/participantes.csv). */
export const IMPORT_TEMPLATE_CSV = [
  TEMPLATE_HEADER,
  "EjemploUno#LAS1,Jugador Ejemplo Uno,LAS,https://www.twitch.tv/canal_ejemplo_uno,si,activo",
  "EjemploDos#EUW,Jugador Ejemplo Dos,EUW,,no,activo",
  "",
].join("\n")

// ─────────────────────────────────────────────────────────────────────────────
// CSV (RFC 4180)
// ─────────────────────────────────────────────────────────────────────────────

export interface CsvRecord {
  /** Línea física (base 1) donde empieza el registro. */
  line: number
  fields: string[]
}

export class CsvParseError extends Error {
  constructor(message: string, readonly line: number) {
    super(message)
    this.name = "CsvParseError"
  }
}

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/** Usa ";" si la primera línea tiene más ";" que "," fuera de comillas; si no, ",". */
export function detectDelimiter(text: string): "," | ";" {
  let commas = 0
  let semicolons = 0
  let inQuotes = false
  for (const c of text) {
    if (c === '"') inQuotes = !inQuotes
    else if (!inQuotes && (c === "\n" || c === "\r")) break
    else if (!inQuotes && c === ",") commas++
    else if (!inQuotes && c === ";") semicolons++
  }
  return semicolons > commas ? ";" : ","
}

/**
 * Parser RFC 4180: campos entre comillas, comillas escapadas (""), separadores y saltos
 * de línea dentro de comillas, y finales de línea CRLF, LF o CR. Es tolerante con una
 * comilla suelta dentro de un campo sin comillas (se conserva literal).
 */
export function parseCsv(text: string, delimiter: "," | ";" = ","): CsvRecord[] {
  const records: CsvRecord[] = []
  let fields: string[] = []
  let field = ""
  let inQuotes = false
  let fieldQuoted = false
  let line = 1
  let recordLine = 1
  let i = 0
  const n = text.length

  const endRecord = () => {
    fields.push(field)
    records.push({ line: recordLine, fields })
    fields = []
    field = ""
    fieldQuoted = false
  }

  while (i < n) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      if (c === "\n") line++
      field += c
      i++
      continue
    }
    if (c === '"' && field === "" && !fieldQuoted) {
      inQuotes = true
      fieldQuoted = true
      i++
      continue
    }
    if (c === delimiter) {
      fields.push(field)
      field = ""
      fieldQuoted = false
      i++
      continue
    }
    if (c === "\r" || c === "\n") {
      endRecord()
      if (c === "\r" && text[i + 1] === "\n") i++
      i++
      line++
      recordLine = line
      continue
    }
    field += c
    i++
  }

  if (inQuotes) {
    throw new CsvParseError(`Comillas sin cerrar en el registro que empieza en la línea ${recordLine}.`, recordLine)
  }
  if (field !== "" || fields.length > 0 || fieldQuoted) endRecord()
  return records
}

// ─────────────────────────────────────────────────────────────────────────────
// Encabezado
// ─────────────────────────────────────────────────────────────────────────────

export type ImportColumn =
  | "riot_id"
  | "game_name"
  | "tag_line"
  | "alias"
  | "region"
  | "stream"
  | "cuenta_principal"
  | "estado"

const HEADER_ALIASES: Record<string, ImportColumn> = {
  riot_id: "riot_id",
  riotid: "riot_id",
  id_riot: "riot_id",
  game_name: "game_name",
  gamename: "game_name",
  nombre_de_juego: "game_name",
  tag_line: "tag_line",
  tagline: "tag_line",
  tag: "tag_line",
  alias: "alias",
  nombre: "alias",
  apodo: "alias",
  region: "region",
  servidor: "region",
  server: "region",
  plataforma: "region",
  // Ciclo 8: un único enlace de streaming (Twitch, Kick o YouTube); la plataforma se deduce del enlace.
  stream: "stream",
  stream_url: "stream",
  streaming: "stream",
  enlace_stream: "stream",
  enlace_streaming: "stream",
  enlace_de_streaming: "stream",
  enlace_de_stream: "stream",
  link_stream: "stream",
  canal_de_streaming: "stream",
  // Encabezados anteriores (solo Twitch), aceptados por compatibilidad.
  twitch: "stream",
  twitch_username: "stream",
  usuario_twitch: "stream",
  canal_twitch: "stream",
  cuenta_principal: "cuenta_principal",
  principal: "cuenta_principal",
  estado: "estado",
  active: "estado",
  activo: "estado",
}

/** "Riot ID" → "riot_id", "Región" → "region", "Cuenta-Principal" → "cuenta_principal". */
export function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-.]+/g, "_")
}

export interface HeaderMapping {
  columns: Partial<Record<ImportColumn, number>>
  warnings: string[]
}

export function resolveHeader(headerFields: string[]): { ok: true; mapping: HeaderMapping } | { ok: false; error: string } {
  const columns: Partial<Record<ImportColumn, number>> = {}
  const warnings: string[] = []
  const problems: string[] = []

  headerFields.forEach((raw, index) => {
    const key = normalizeHeader(raw)
    if (!key) return
    const column = HEADER_ALIASES[key]
    if (!column) {
      warnings.push(`Columna «${raw.trim()}» no reconocida: se ignora.`)
      return
    }
    if (columns[column] !== undefined) {
      problems.push(`La columna «${column}» aparece más de una vez.`)
      return
    }
    columns[column] = index
  })

  const hasRiotId = columns.riot_id !== undefined
  const hasSplitId = columns.game_name !== undefined && columns.tag_line !== undefined
  if (!hasRiotId && !hasSplitId) {
    problems.push("Falta el Riot ID: agrega la columna «riot_id» (Nombre#TAG) o las columnas «game_name» y «tag_line».")
  }
  if (hasRiotId && (columns.game_name !== undefined || columns.tag_line !== undefined)) {
    warnings.push("Se usa «riot_id»; las columnas «game_name»/«tag_line» solo se usan si «riot_id» está vacío.")
  }
  if (columns.alias === undefined) problems.push("Falta la columna obligatoria «alias» (o «nombre»).")
  if (columns.region === undefined) problems.push("Falta la columna obligatoria «region» (o «servidor»).")
  if (columns.cuenta_principal !== undefined) {
    warnings.push("La columna «cuenta_principal» es informativa: se muestra en la vista previa pero no se guarda.")
  }

  if (problems.length > 0) return { ok: false, error: `Encabezado inválido. ${problems.join(" ")}` }
  return { ok: true, mapping: { columns, warnings } }
}

// ─────────────────────────────────────────────────────────────────────────────
// Validación de campos
// ─────────────────────────────────────────────────────────────────────────────

export function riotIdKey(gameName: string, tagLine: string): string {
  return `${gameName.trim().toLowerCase()}#${tagLine.trim().toLowerCase()}`
}

export function validateGameName(gameName: string): string | null {
  const length = Array.from(gameName).length
  if (length === 0) return "El nombre del Riot ID es obligatorio."
  if (gameName.includes("#")) return "El nombre del Riot ID no puede contener «#»."
  if (CONTROL_CHARS_RE.test(gameName)) return "El nombre del Riot ID contiene caracteres no permitidos."
  if (length < GAME_NAME_MIN || length > GAME_NAME_MAX) {
    return `El nombre del Riot ID debe tener entre ${GAME_NAME_MIN} y ${GAME_NAME_MAX} caracteres.`
  }
  return null
}

export function validateTagLine(tagLine: string): string | null {
  if (!tagLine) return "El tag del Riot ID es obligatorio."
  if (!TAG_LINE_RE.test(tagLine)) return "El tag debe tener entre 3 y 5 caracteres alfanuméricos."
  return null
}

/** Separa "Nombre#TAG". Devuelve error si no hay exactamente un «#». */
export function splitRiotId(value: string): { gameName: string; tagLine: string } | null {
  const trimmed = value.trim()
  const index = trimmed.indexOf("#")
  if (index < 0 || trimmed.indexOf("#", index + 1) >= 0) return null
  return { gameName: trimmed.slice(0, index).trim(), tagLine: trimmed.slice(index + 1).trim() }
}

const ACTIVE_VALUES = new Set(["activo", "activa", "active", "true", "si", "s", "1", "yes", "y"])
const INACTIVE_VALUES = new Set(["inactivo", "inactiva", "inactive", "false", "no", "n", "0"])

/** "activo"/"inactivo"/"true"/"false"/"sí"/"no"; vacío = activo. */
export function parseActiveInput(value: string): { active: boolean; error: string | null } {
  const v = normalizeHeader(value)
  if (!v || ACTIVE_VALUES.has(v)) return { active: true, error: null }
  if (INACTIVE_VALUES.has(v)) return { active: false, error: null }
  return { active: true, error: `Estado «${value.trim()}» no válido: usa «activo» o «inactivo».` }
}

function regionError(input: string): string {
  if (!input.trim()) return "La región es obligatoria."
  const labels = PLATFORM_IDS.map((id) => PLATFORMS[id].label).join(", ")
  return `Región «${input.trim()}» no válida. Usa una de: ${labels} (o su código, p. ej. LA2).`
}

// ─────────────────────────────────────────────────────────────────────────────
// Análisis completo
// ─────────────────────────────────────────────────────────────────────────────

export type AnalyzeResult =
  | { ok: true; rows: ImportRow[]; summary: ImportSummary; warnings: string[] }
  | { ok: false; error: string }

function cell(fields: string[], index: number | undefined): string {
  if (index === undefined) return ""
  return (fields[index] ?? "").trim()
}

function buildRow(record: CsvRecord, headerLength: number, mapping: HeaderMapping): ImportRow {
  const { columns } = mapping
  const f = record.fields
  const errors: ImportFieldError[] = []

  // Riot ID
  let gameName = ""
  let tagLine = ""
  const riotIdRaw = cell(f, columns.riot_id)
  if (riotIdRaw) {
    const parts = splitRiotId(riotIdRaw)
    if (parts) {
      gameName = parts.gameName
      tagLine = parts.tagLine
    } else {
      errors.push({ field: "riot_id", message: "El Riot ID debe tener el formato Nombre#TAG." })
    }
  } else if (columns.game_name !== undefined && columns.tag_line !== undefined) {
    gameName = cell(f, columns.game_name)
    tagLine = cell(f, columns.tag_line).replace(/^#/, "")
  }
  if (errors.length === 0) {
    if (!gameName && !tagLine) {
      errors.push({ field: "riot_id", message: "El Riot ID es obligatorio." })
    } else {
      const nameError = validateGameName(gameName)
      if (nameError) errors.push({ field: "riot_id", message: nameError })
      const tagError = validateTagLine(tagLine)
      if (tagError) errors.push({ field: "riot_id", message: tagError })
    }
  }

  // Alias
  const alias = cell(f, columns.alias)
  const aliasLength = Array.from(alias).length
  if (aliasLength === 0) errors.push({ field: "alias", message: "El alias es obligatorio." })
  else if (aliasLength > ALIAS_MAX_LENGTH) {
    errors.push({ field: "alias", message: `El alias no puede superar ${ALIAS_MAX_LENGTH} caracteres.` })
  } else if (CONTROL_CHARS_RE.test(alias)) {
    errors.push({ field: "alias", message: "El alias contiene caracteres no permitidos." })
  }

  // Región
  const regionInput = cell(f, columns.region)
  const region = parsePlatform(regionInput)
  if (!region) errors.push({ field: "region", message: regionError(regionInput) })

  // Enlace de streaming (Ciclo 8): Twitch, Kick o YouTube; vacío = sin canal.
  const stream = parseStreamUrl(cell(f, columns.stream))
  if (!stream.ok) errors.push({ field: "stream", message: stream.error })
  const channel = stream.ok ? stream.value : null

  // Estado
  const estado = parseActiveInput(cell(f, columns.estado))
  if (estado.error) errors.push({ field: "estado", message: estado.error })

  // Columnas sobrantes con contenido
  if (f.length > headerLength && f.slice(headerLength).some((v) => v.trim() !== "")) {
    errors.push({ field: "row", message: "La fila tiene más columnas que el encabezado (¿falta poner comillas?)." })
  }

  const cuentaPrincipal = cell(f, columns.cuenta_principal) || null

  return {
    line: record.line,
    riotId: gameName || tagLine ? `${gameName}#${tagLine}` : riotIdRaw,
    gameName,
    tagLine,
    alias,
    region,
    regionInput,
    streamUrl: channel?.url ?? null,
    streamPlatform: channel?.platform ?? null,
    // Compatibilidad: la columna histórica solo guarda canales de Twitch (se elimina en el ciclo 9).
    twitchUsername: channel?.platform === "twitch" ? channel.channel : null,
    cuentaPrincipal,
    active: estado.active,
    puuid: null,
    status: errors.length > 0 ? "invalid" : "valid",
    errors,
  }
}

export function summarizeRows(rows: ImportRow[]): ImportSummary {
  const summary: ImportSummary = { total: rows.length, valid: 0, duplicates: 0, existing: 0, invalid: 0 }
  for (const row of rows) {
    if (row.status === "valid") summary.valid++
    else if (row.status === "duplicate_in_file") summary.duplicates++
    else if (row.status === "already_exists") summary.existing++
    else summary.invalid++
  }
  return summary
}

/**
 * Parsea y valida el CSV completo. `existing` son los participantes ya registrados
 * (cualquier estado), comparados sin distinguir mayúsculas.
 */
export function analyzeParticipantCsv(csv: string, existing: ExistingParticipantKey[]): AnalyzeResult {
  if (utf8ByteLength(csv) > MAX_IMPORT_BYTES) {
    return { ok: false, error: `El archivo supera el tamaño máximo de ${Math.round(MAX_IMPORT_BYTES / 1024)} KB.` }
  }
  const text = stripBom(csv)
  if (!text.trim()) return { ok: false, error: "El archivo está vacío." }

  let records: CsvRecord[]
  try {
    records = parseCsv(text, detectDelimiter(text))
  } catch (error) {
    if (error instanceof CsvParseError) return { ok: false, error: error.message }
    throw error
  }

  const nonEmpty = records.filter((r) => r.fields.some((v) => v.trim() !== ""))
  const [header, ...dataRecords] = nonEmpty
  if (!header) return { ok: false, error: "El archivo está vacío." }

  const headerResult = resolveHeader(header.fields)
  if (!headerResult.ok) return { ok: false, error: headerResult.error }
  const { mapping } = headerResult

  if (dataRecords.length === 0) return { ok: false, error: "El archivo no contiene filas de participantes." }
  if (dataRecords.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      error: `El archivo tiene ${dataRecords.length} filas; el máximo por importación es ${MAX_IMPORT_ROWS}.`,
    }
  }

  const existingKeys = new Set(existing.map((p) => riotIdKey(p.gameName, p.tagLine)))
  const firstLineByKey = new Map<string, number>()

  const rows = dataRecords.map((record) => {
    const row = buildRow(record, header.fields.length, mapping)
    if (row.status === "invalid") return row
    const key = riotIdKey(row.gameName, row.tagLine)
    if (existingKeys.has(key)) {
      row.status = "already_exists"
      row.errors.push({ field: "riot_id", message: "Este Riot ID ya está registrado en el desafío." })
      return row
    }
    const firstLine = firstLineByKey.get(key)
    if (firstLine !== undefined) {
      row.status = "duplicate_in_file"
      row.errors.push({ field: "riot_id", message: `Riot ID repetido: ya aparece en la línea ${firstLine}.` })
      return row
    }
    firstLineByKey.set(key, row.line)
    return row
  })

  return { ok: true, rows, summary: summarizeRows(rows), warnings: mapping.warnings }
}

// ─────────────────────────────────────────────────────────────────────────────
// Verificación en Riot (resultado aplicado de forma pura)
// ─────────────────────────────────────────────────────────────────────────────

export type RiotLookupOutcome =
  | { kind: "found"; puuid: string }
  | { kind: "not_found" }
  | { kind: "error" }
  | { kind: "skipped" }

/**
 * Aplica los resultados de account-v1 (por número de línea) a las filas válidas:
 * cuenta inexistente o no verificable → invalid; mismo PUUID que otra fila → duplicate_in_file;
 * PUUID ya guardado en la base → already_exists.
 */
export function applyRiotVerification(
  rows: ImportRow[],
  outcomes: Map<number, RiotLookupOutcome>,
  existingPuuids: Set<string>,
): ImportRow[] {
  const firstLineByPuuid = new Map<string, number>()
  return rows.map((original) => {
    const outcome = outcomes.get(original.line)
    if (original.status !== "valid" || !outcome) return original
    const row: ImportRow = { ...original, errors: [...original.errors] }
    switch (outcome.kind) {
      case "not_found":
        row.status = "invalid"
        row.errors.push({ field: "riot_id", message: "La cuenta no existe en Riot: revisa el nombre y el tag." })
        return row
      case "error":
        row.status = "invalid"
        row.errors.push({ field: "riot_id", message: "No se pudo verificar la cuenta en Riot; inténtalo más tarde." })
        return row
      case "skipped":
        row.status = "invalid"
        row.errors.push({ field: "riot_id", message: "Verificación en Riot interrumpida; inténtalo más tarde." })
        return row
      case "found": {
        row.puuid = outcome.puuid
        if (existingPuuids.has(outcome.puuid)) {
          row.status = "already_exists"
          row.errors.push({ field: "riot_id", message: "Esta cuenta de Riot ya está registrada (mismo PUUID)." })
          return row
        }
        const firstLine = firstLineByPuuid.get(outcome.puuid)
        if (firstLine !== undefined) {
          row.status = "duplicate_in_file"
          row.errors.push({ field: "riot_id", message: `Misma cuenta de Riot que la línea ${firstLine}.` })
          return row
        }
        firstLineByPuuid.set(outcome.puuid, row.line)
        return row
      }
    }
  })
}

/**
 * Representación canónica de lo que se importaría. Su hash es el `importId`: la confirmación
 * solo procede si el contenido recalculado coincide con el previsualizado.
 */
export function canonicalImportPayload(rows: ImportRow[], verifyRiot: boolean): string {
  const valid = rows
    .filter((r) => r.status === "valid")
    .map((r) => [r.line, r.gameName, r.tagLine, r.alias, r.region, r.streamUrl, r.active, r.puuid])
  return JSON.stringify({ v: 2, verifyRiot, rows: valid })
}
