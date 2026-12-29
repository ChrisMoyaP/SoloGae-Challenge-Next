-- ============================================================================
-- Ciclo 7 — RF-C7-03 (capturas por franja de 30 min) y RF-C7-07 (sincronización, completa RF-75).
--
-- Estado: PROPUESTA. No aplicada en ningún entorno (ni testing ni producción).
--
-- rank_snapshot_captures → una captura de rango por participante y franja de 30 min (slot = inicio
--                          de la franja en UTC; coincide con :00/:30 de Chile porque sus desfases son
--                          de horas completas). captured_at = hora REAL de la lectura en Riot.
--                          UNIQUE (participant_id, slot): repetir la ejecución en la misma franja no
--                          duplica. Las franjas omitidas no se inventan. rank_snapshots NO cambia
--                          (sigue siendo el último valor del día que leen los gráficos).
--
-- participant_sync_status (RF-75) → columnas aditivas, sin tocar las existentes:
--   last_snapshot_at     último snapshot exitoso del participante;
--   last_snapshot_error  código del último snapshot fallido (nunca mensajes de Riot);
--   baseline_status      estado de la línea base (pending | captured | needs_review | error);
--   pending_matches      partidas que quedaron pendientes en la última ingesta (0 = al día).
--
-- Idempotente y no destructiva.
-- Reversión (manual, solo si nunca se usaron):
--   DROP TABLE IF EXISTS rank_snapshot_captures;
--   (las columnas de participant_sync_status pueden quedarse: la aplicación las ignora sin datos)
-- ============================================================================

CREATE TABLE IF NOT EXISTS rank_snapshot_captures (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id  UUID NOT NULL REFERENCES participants(id),
  event_key       TEXT NOT NULL,
  slot            TIMESTAMPTZ NOT NULL,
  captured_at     TIMESTAMPTZ NOT NULL,
  tier            TEXT NOT NULL,
  rank            TEXT NOT NULL,
  lp              INTEGER NOT NULL,
  rank_value      INTEGER NOT NULL,
  wins            INTEGER NOT NULL,
  losses          INTEGER NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (participant_id, slot)
);

-- Estado y cobertura por edición y franja.
CREATE INDEX IF NOT EXISTS rank_snapshot_captures_event_slot_idx ON rank_snapshot_captures (event_key, slot);

ALTER TABLE participant_sync_status ADD COLUMN IF NOT EXISTS last_snapshot_at TIMESTAMPTZ;
ALTER TABLE participant_sync_status ADD COLUMN IF NOT EXISTS last_snapshot_error TEXT CHECK (last_snapshot_error IS NULL OR last_snapshot_error IN ('unranked', 'riot_failed', 'puuid_unresolved', 'save_failed'));
ALTER TABLE participant_sync_status ADD COLUMN IF NOT EXISTS baseline_status TEXT CHECK (baseline_status IS NULL OR baseline_status IN ('pending', 'captured', 'needs_review', 'error'));
ALTER TABLE participant_sync_status ADD COLUMN IF NOT EXISTS pending_matches INTEGER NOT NULL DEFAULT 0;
