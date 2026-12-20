-- ============================================================================
-- Ciclo 6 — RF-C6-14 / RF-C6-15: cierre del torneo y resultados definitivos.
--
-- Estado: PROPUESTA. No aplicada en ningún entorno (ni testing ni producción).
--         Aplicar primero en una rama Neon aislada (pnpm db:migrate:testing, ver
--         docs/CYCLE_6_VALIDACION_MANUAL.md) y luego, con autorización y respaldo, en producción.
--
-- tournament_closures         → un cierre por periodo (event_key = "<inicio>|<fin>", igual que
--                               prize_draws). Estado 'capturing' o 'approved' (quién y cuándo).
-- tournament_final_standings  → rango definitivo de cada participante, capturado después de su
--                               última partida iniciada dentro del periodo (decisión D1). Las
--                               filas 'captured'/'manual' no se modifican (lo garantiza la
--                               aplicación con ON CONFLICT ... WHERE). 'manual' exige evidencia.
-- tournament_results          → ganadores y montos calculados en el servidor al aprobar, con el
--                               ranking y las estadísticas congelados (JSONB) y su huella SHA-256.
--
-- La aplicación tolera su ausencia: sin estas tablas el cierre figura "sin iniciar" y el sitio
-- funciona como antes (los resultados posteriores al fin quedan provisionales).
--
-- Idempotente y no destructiva.
-- Reversión (manual, solo antes de usar el cierre):
--   DROP TABLE IF EXISTS tournament_results; DROP TABLE IF EXISTS tournament_final_standings;
--   DROP TABLE IF EXISTS tournament_closures;
-- ============================================================================

CREATE TABLE IF NOT EXISTS tournament_closures (
  event_key    TEXT PRIMARY KEY,
  status       TEXT NOT NULL DEFAULT 'capturing' CHECK (status IN ('capturing', 'approved')),
  event_end    TIMESTAMPTZ NOT NULL,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at  TIMESTAMPTZ,
  approved_by  TEXT,
  CHECK (status <> 'approved' OR (approved_at IS NOT NULL AND approved_by IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS tournament_final_standings (
  event_key       TEXT NOT NULL REFERENCES tournament_closures(event_key),
  participant_id  UUID NOT NULL REFERENCES participants(id),
  status          TEXT NOT NULL CHECK (status IN ('observed', 'pending_game', 'captured', 'needs_review', 'error', 'manual')),
  tier            TEXT,
  rank            TEXT,
  lp              INTEGER,
  wins            INTEGER,
  losses          INTEGER,
  last_match_id   TEXT,
  last_match_end  BIGINT,
  observed_at     TIMESTAMPTZ,
  captured_at     TIMESTAMPTZ,
  reason          TEXT,
  evidence        TEXT,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_key, participant_id),
  CHECK (status <> 'manual' OR evidence IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS tournament_results (
  event_key     TEXT PRIMARY KEY REFERENCES tournament_closures(event_key),
  computed_at   TIMESTAMPTZ NOT NULL,
  payload       JSONB NOT NULL,
  payload_hash  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Revisión administrativa: participantes por estado de captura.
CREATE INDEX IF NOT EXISTS tournament_final_standings_status_idx ON tournament_final_standings (event_key, status);
