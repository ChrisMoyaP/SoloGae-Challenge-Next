-- ============================================================================
-- RF-75 — Última sincronización individual de cada participante.
--
-- Estado: PROPUESTA. No aplicada en ningún entorno (ni testing ni producción).
--         Aplicar primero en la rama Neon `testing` (pnpm db:migrate:testing) y luego, con
--         autorización y respaldo, en producción.
--
-- Registra, por participante, el último intento de la ingesta de partidas, la última
-- sincronización exitosa y el código del último error (nunca mensajes de Riot ni datos
-- sensibles). No reemplaza ni modifica tablas existentes.
--
-- La aplicación tolera su ausencia: si la tabla no existe, la ingesta omite el registro
-- (42P01) y el perfil usa la estimación global anterior.
--
-- Idempotente y no destructiva.
-- Reversión (manual): DROP TABLE IF EXISTS participant_sync_status;
-- ============================================================================

CREATE TABLE IF NOT EXISTS participant_sync_status (
  participant_id  UUID PRIMARY KEY REFERENCES participants(id),
  last_attempt_at TIMESTAMPTZ NOT NULL,
  last_success_at TIMESTAMPTZ,
  last_error      TEXT CHECK (last_error IS NULL OR last_error IN ('puuid_unresolved', 'list_failed', 'detail_pending', 'save_failed', 'unexpected')),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Participantes desactualizados: consulta por antigüedad del último éxito.
CREATE INDEX IF NOT EXISTS participant_sync_status_success_idx ON participant_sync_status (last_success_at);
