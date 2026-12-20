-- ============================================================================
-- Ciclo 7 — RF-C7-08 (D4, D6/D7): trabajos programados, lease atómico, registro y alertas.
--
-- Estado: PROPUESTA. No aplicada en ningún entorno (ni testing ni producción).
--         Aplicar primero en una rama Neon aislada (pnpm db:migrate:testing) y luego, con
--         autorización y respaldo, en producción ANTES de activar los Cron Triggers del Worker.
--
-- scheduled_job_leases → un lease por trabajo ('ingest' | 'snapshot'). Se adquiere con un único
--                        INSERT … ON CONFLICT (job) DO UPDATE … WHERE lease_until < now() RETURNING
--                        (atómico; el driver HTTP de Neon no mantiene sesión: sin advisory locks).
--                        Se libera solo con el run_id dueño. Expira solo si la ejecución se corta.
-- scheduled_job_runs   → historial de ejecuciones (run_id único, estado, resumen JSONB sin datos
--                        sensibles, código de error). Las rutas antiguas (/api/ingest-matches del
--                        cron de Vercel y /api/snapshot) comparten el mismo lease y registro.
-- scheduled_job_alerts → estado de cada alerta (activa/recuperada, último envío) para limitar la
--                        frecuencia de correos y avisar la recuperación.
--
-- La aplicación tolera su ausencia: sin estas tablas los trabajos se ejecutan sin lease ni registro
-- (como antes del ciclo 7) y /api/jobs/status informa migrated: false.
--
-- Idempotente y no destructiva.
-- Reversión (manual, solo si nunca se usaron):
--   DROP TABLE IF EXISTS scheduled_job_alerts; DROP TABLE IF EXISTS scheduled_job_runs;
--   DROP TABLE IF EXISTS scheduled_job_leases;
-- ============================================================================

CREATE TABLE IF NOT EXISTS scheduled_job_leases (
  job          TEXT PRIMARY KEY CHECK (job IN ('ingest', 'snapshot')),
  run_id       TEXT NOT NULL,
  lease_until  TIMESTAMPTZ NOT NULL,
  acquired_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scheduled_job_runs (
  run_id       TEXT PRIMARY KEY,
  job          TEXT NOT NULL CHECK (job IN ('ingest', 'snapshot')),
  source       TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed', 'incomplete')),
  started_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at  TIMESTAMPTZ,
  lease_until  TIMESTAMPTZ NOT NULL,
  error_code   TEXT,
  summary      JSONB
);

-- Consulta de estado y alertas: últimas ejecuciones por trabajo.
CREATE INDEX IF NOT EXISTS scheduled_job_runs_job_started_idx ON scheduled_job_runs (job, started_at);

CREATE TABLE IF NOT EXISTS scheduled_job_alerts (
  alert_key          TEXT PRIMARY KEY,
  state              TEXT NOT NULL CHECK (state IN ('firing', 'resolved')),
  first_detected_at  TIMESTAMPTZ NOT NULL,
  last_sent_at       TIMESTAMPTZ,
  resolved_at        TIMESTAMPTZ,
  occurrences        INTEGER NOT NULL DEFAULT 1,
  detail             TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
