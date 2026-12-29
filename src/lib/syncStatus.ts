import sql from "@/lib/db"

/**
 * RF-75 — Sincronización individual de cada participante.
 *
 * Distingue: último intento, última sincronización exitosa, último error, última partida
 * registrada y último snapshot de rango. La fecha de la última partida NO es la fecha de
 * actualización: un participante que no juega sigue sincronizado si la ingesta corrió bien.
 *
 * Persistencia: tabla `participant_sync_status` (scripts/sql/2026-12-rf75-participant-sync.sql).
 * Mientras la migración no esté aplicada, la escritura se omite sin afectar la ingesta y la
 * lectura usa la estimación global anterior (`source: "global"`).
 */

import { parseSyncError, type SyncAttemptResult, type SyncErrorCode } from "./syncStatusShared"

export * from "./syncStatusShared"

/** true si el error de Postgres indica que la tabla aún no existe (migración sin aplicar). */
function isMissingTable(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "42P01"
}

/**
 * Registra los resultados de una ejecución de la ingesta. Nunca lanza: si la tabla no existe
 * devuelve "table_missing"; ante otro error, "error" (la ingesta ya terminó y no se revierte).
 */
export async function recordSyncResults(results: SyncAttemptResult[]): Promise<"recorded" | "table_missing" | "error" | "empty"> {
  if (results.length === 0) return "empty"
  try {
    for (const r of results) {
      const at = new Date(r.attemptMs).toISOString()
      await sql`
        INSERT INTO participant_sync_status (participant_id, last_attempt_at, last_success_at, last_error, updated_at)
        VALUES (${r.participantId}, ${at}::timestamptz, ${r.ok ? at : null}::timestamptz, ${r.error}, now())
        ON CONFLICT (participant_id) DO UPDATE SET
          last_attempt_at = EXCLUDED.last_attempt_at,
          last_success_at = COALESCE(EXCLUDED.last_success_at, participant_sync_status.last_success_at),
          last_error = EXCLUDED.last_error,
          updated_at = now()
      `
    }
    return "recorded"
  } catch (err) {
    if (isMissingTable(err)) return "table_missing"
    console.error("[sync-status] No se pudo registrar la sincronización", err instanceof Error ? err.name : "desconocido")
    return "error"
  }
}

interface SyncRow {
  attempt_ms: number | string | null
  success_ms: number | string | null
  last_error: string | null
}

const toMs = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v))

/** Registro de un participante; null si la tabla aún no existe o no hay fila. */
export async function loadParticipantSync(participantId: string): Promise<{ lastAttemptMs: number | null; lastSuccessMs: number | null; lastError: SyncErrorCode | null } | null> {
  try {
    const rows = (await sql`
      SELECT (EXTRACT(EPOCH FROM last_attempt_at) * 1000)::bigint AS attempt_ms,
             (EXTRACT(EPOCH FROM last_success_at) * 1000)::bigint AS success_ms,
             last_error
      FROM participant_sync_status
      WHERE participant_id = ${participantId}
    `) as SyncRow[]
    const r = rows[0]
    if (!r) return null
    return { lastAttemptMs: toMs(r.attempt_ms), lastSuccessMs: toMs(r.success_ms), lastError: parseSyncError(r.last_error) }
  } catch (err) {
    if (!isMissingTable(err)) console.error("[sync-status] No se pudo leer la sincronización", err instanceof Error ? err.name : "desconocido")
    return null
  }
}

// ─────────────────────────────── RF-C7-07 (columnas aditivas) ───────────────────────────────

/** true si el error indica una columna inexistente (migración del ciclo 7 sin aplicar). */
function isMissingColumn(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "42703"
}

function logBestEffort(what: string, err: unknown) {
  if (isMissingTable(err) || isMissingColumn(err)) return
  console.warn(`[sync-status] No se pudo registrar ${what}`, err instanceof Error ? err.name : "desconocido")
}

/**
 * RF-C7-07 — Partidas pendientes por participante tras una ingesta (0 = al día). Mejor esfuerzo:
 * solo actualiza filas existentes y nunca lanza (sin la migración del ciclo 7 no hace nada).
 */
export async function recordPendingMatches(rows: { participantId: string; pending: number }[]): Promise<boolean> {
  if (rows.length === 0) return true
  try {
    await sql`
      UPDATE participant_sync_status s
      SET pending_matches = v.pending, updated_at = now()
      FROM unnest(${rows.map((r) => r.participantId)}::uuid[], ${rows.map((r) => r.pending)}::int[]) AS v(id, pending)
      WHERE s.participant_id = v.id
    `
    return true
  } catch (err) {
    logBestEffort("las partidas pendientes", err)
    return false
  }
}

/** Códigos del último snapshot de un participante (nunca mensajes de Riot). */
export type SnapshotSyncError = "unranked" | "riot_failed" | "puuid_unresolved" | "save_failed"
