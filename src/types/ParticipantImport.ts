import type { StreamPlatform } from "@/lib/streams/streamUrl"
import type { PlatformId } from "@/constants/regions"

/** RF-04: estado de cada fila de un CSV de participantes tras validarla. */
export type ImportRowStatus = "valid" | "duplicate_in_file" | "already_exists" | "invalid"

/** Campo de la fila al que se refiere un error (o "row" si afecta a toda la fila). */
export type ImportField = "riot_id" | "alias" | "region" | "stream" | "estado" | "row"

export interface ImportFieldError {
  field: ImportField
  message: string
}

export interface ImportRow {
  /** Número de línea (base 1) del CSV donde empieza el registro. */
  line: number
  /** Riot ID tal como se interpretó ("Nombre#TAG"), vacío si no se pudo leer. */
  riotId: string
  gameName: string
  tagLine: string
  alias: string
  /** Plataforma normalizada; null si falta o no es válida. */
  region: PlatformId | null
  /** Valor original de la columna región (para mostrarlo si es inválido). */
  regionInput: string
  /** Ciclo 8: enlace canónico del canal (Twitch, Kick o YouTube); null si no transmite. */
  streamUrl: string | null
  streamPlatform: StreamPlatform | null
  /** Usuario de Twitch (solo si el enlace es de Twitch): columna histórica, se elimina en el ciclo 9. */
  twitchUsername: string | null
  /** Columna informativa: no se guarda en la base de datos. */
  cuentaPrincipal: string | null
  active: boolean
  /** PUUID resuelto al verificar en Riot (solo con verificación activada). */
  puuid: string | null
  status: ImportRowStatus
  errors: ImportFieldError[]
}

export interface ImportSummary {
  total: number
  valid: number
  duplicates: number
  existing: number
  invalid: number
}

/** Participante ya registrado (claves en minúsculas para comparar sin distinguir mayúsculas). */
export interface ExistingParticipantKey {
  gameName: string
  tagLine: string
  puuid: string | null
}

export type ImportMode = "preview" | "commit"

export interface ImportRequestBody {
  csv: string
  mode: ImportMode
  verifyRiot?: boolean
  confirm?: boolean
  importId?: string
}

export interface ImportPreviewResponse {
  mode: "preview"
  importId: string
  rows: ImportRow[]
  summary: ImportSummary
  warnings: string[]
  verifiedRiot: boolean
}

export interface ImportCommitError {
  line: number
  riotId: string
  message: string
}

export interface ImportCommitResponse {
  mode: "commit"
  imported: number
  skipped: number
  rejected: number
  errors: ImportCommitError[]
  summary: ImportSummary
  warnings: string[]
}

export interface ImportErrorResponse {
  error: string
}
