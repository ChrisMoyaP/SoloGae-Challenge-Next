import { formatCalendarDayMonth, formatEventShortDateTime } from "@/constants/events"
import { SYNC_ERROR_LABEL, SYNC_STALE_AFTER_MS, type ParticipantSyncInfo } from "@/lib/syncStatusShared"
import "./styles.css"

/**
 * RF-75 — Estado de sincronización de un participante (perfil). Fechas en hora de Chile (RF-83).
 * Distingue la sincronización (cuándo se revisó a Riot) de la última partida jugada.
 */
export default function SyncStatus({ sync }: { sync: ParticipantSyncInfo | undefined }) {
  if (!sync || sync.source === "none") {
    return <p className="sync-status" data-testid="sync-status" data-state="none">Aún no hay sincronizaciones registradas para este participante.</p>
  }
  const hours = Math.round(SYNC_STALE_AFTER_MS / 3_600_000)
  const state = sync.lastError ? "error" : sync.stale ? "stale" : "ok"
  return (
    <div className={`sync-status sync-${state}`} data-testid="sync-status" data-state={state} data-source={sync.source}>
      <span>
        Última sincronización:{" "}
        <strong>{sync.lastSuccessMs !== null ? `${formatEventShortDateTime(sync.lastSuccessMs)} (hora de Chile)` : "sin éxito registrado"}</strong>
        {sync.source === "global" && " · estimación general"}
      </span>
      {sync.lastAttemptMs !== null && sync.lastAttemptMs !== sync.lastSuccessMs && (
        <span>Último intento: {formatEventShortDateTime(sync.lastAttemptMs)}</span>
      )}
      <span>Última partida registrada: {sync.lastMatchMs !== null ? formatEventShortDateTime(sync.lastMatchMs) : "—"}</span>
      <span>Último snapshot de rango: {sync.lastSnapshotDate ? formatCalendarDayMonth(sync.lastSnapshotDate) : "—"}</span>
      {sync.lastError && <span className="sync-alert" role="status">{SYNC_ERROR_LABEL[sync.lastError]}.</span>}
      {!sync.lastError && sync.stale && (
        <span className="sync-alert" role="status">Información desactualizada: más de {hours} h sin una sincronización exitosa.</span>
      )}
    </div>
  )
}
