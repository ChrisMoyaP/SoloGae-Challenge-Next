-- ============================================================================
-- Ciclo 7 — RF-C7-04 (línea base, D3) y RF-C7-05 (pozo congelado, D2).
--
-- Estado: PROPUESTA. No aplicada en ningún entorno (ni testing ni producción).
--         Necesaria antes del 15-ene-2027 00:00 (hora de Chile).
--
-- tournament_baselines → estado de la línea base por participante y edición (event_key =
--                        "<inicio>|<fin>", igual que prize_draws y el cierre). captured_at es la hora
--                        REAL de la captura (nunca se presenta como 00:00). needs_review: hubo una
--                        partida SoloQ (cola 420) después del inicio y antes de la captura; el LP no
--                        se reconstruye. Tras la aprobación manual (approved_at/approved_by) la fila
--                        queda bloqueada (locked) y no se sobrescribe (garantizado con
--                        ON CONFLICT … WHERE locked = false AND status <> 'captured').
--                        Independiente del cierre del ciclo 6 (tournament_closures).
-- tournament_pool      → pozo congelado al inicio: participantes confirmados × inscripción. Una fila
--                        por edición (ON CONFLICT DO NOTHING): no cambia por retiros, suspensiones,
--                        descalificaciones ni cambios posteriores. Sin datos de pagos ni invitados.
--
-- Idempotente y no destructiva.
-- Reversión (manual, solo antes de usarlas):
--   DROP TABLE IF EXISTS tournament_pool; DROP TABLE IF EXISTS tournament_baselines;
-- ============================================================================

CREATE TABLE IF NOT EXISTS tournament_baselines (
  event_key       TEXT NOT NULL,
  participant_id  UUID NOT NULL REFERENCES participants(id),
  status          TEXT NOT NULL CHECK (status IN ('pending', 'captured', 'needs_review', 'error')),
  captured_at     TIMESTAMPTZ,
  tier            TEXT,
  rank            TEXT,
  lp              INTEGER,
  wins            INTEGER,
  losses          INTEGER,
  rank_value      INTEGER,
  reason          TEXT,
  evidence        TEXT,
  attempts        INTEGER NOT NULL DEFAULT 0,
  approved_at     TIMESTAMPTZ,
  approved_by     TEXT,
  locked          BOOLEAN NOT NULL DEFAULT false,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_key, participant_id),
  CHECK (NOT locked OR (status = 'captured' AND approved_at IS NOT NULL AND approved_by IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS tournament_pool (
  event_key     TEXT PRIMARY KEY,
  participants  INTEGER NOT NULL CHECK (participants >= 0),
  entry_fee     INTEGER NOT NULL CHECK (entry_fee > 0),
  total         BIGINT NOT NULL CHECK (total >= 0),
  frozen_at     TIMESTAMPTZ NOT NULL,
  frozen_by     TEXT NOT NULL,
  method        TEXT NOT NULL,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
