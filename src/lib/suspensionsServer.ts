import sql from "@/lib/db"
import { groupSuspensions, type SuspensionPeriod, type SuspensionRow } from "./suspensions"

export interface SuspensionLoad {
  byParticipant: Map<string, SuspensionPeriod[]>
  /** false si la tabla no existe (migración RF-71 sin aplicar) o la consulta falló. */
  available: boolean
}

/**
 * RF-123 — Periodos de suspensión registrados (solo servidor). Tolera la ausencia de la tabla
 * `participant_sanctions` (producción sin la migración RF-71): sin datos no se excluye nada y
 * se informa `available = false`. Nunca lee ni expone el motivo de la sanción.
 */
export async function loadSuspensionPeriods(): Promise<SuspensionLoad> {
  try {
    const rows = (await sql`
      SELECT participant_id, starts_at, ends_at
      FROM participant_sanctions
      WHERE kind = 'suspension' AND starts_at IS NOT NULL
    `) as SuspensionRow[]
    return { byParticipant: groupSuspensions(rows), available: true }
  } catch {
    return { byParticipant: new Map(), available: false }
  }
}
