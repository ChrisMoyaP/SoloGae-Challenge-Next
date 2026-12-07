-- ============================================================================
-- RF-71 / RF-70 / RF-72 — Estado administrativo de participantes, sanciones y sorteos.
--
-- Estado: APLICADA SOLO en la rama Neon `testing` (verificada, RF-64).
--         NO aplicada en producción: requiere autorización y respaldo previo.
--
-- Motivo: hoy `active` (visibilidad) y `twitch_username = 'RETIRADO'` (marca histórica) se
-- usan para representar estados distintos. Se separan, sin cambiar su significado actual:
-- - `active` sigue controlando si el participante aparece en el sitio (sin cambios).
-- - `competition_status`: estado competitivo (active | withdrawn | suspended | disqualified).
-- - `prize_eligible`: pérdida del derecho a premios por decisión administrativa,
--   independiente del estado (p. ej. sigue compitiendo pero sin optar a premios).
-- - `participant_sanctions`: historial PRIVADO de sanciones (motivo y notas nunca se
--   exponen en APIs públicas; las APIs solo leen competition_status y prize_eligible).
-- - `prize_draws`: registro auditable del sorteo de desempate de El Constante (RF-72).
--
-- Ninguna regla se aplica automáticamente a partir de estadísticas (RF-71).
-- No se define cómo afecta una suspensión a las partidas: pendiente de reglamento.
--
-- Idempotente y no destructiva (IF NOT EXISTS; restricciones solo si no existen).
-- Reversión (manual, si nunca se usaron):
--   DROP TABLE IF EXISTS prize_draws; DROP TABLE IF EXISTS participant_sanctions;
--   ALTER TABLE participants DROP CONSTRAINT IF EXISTS participants_competition_status_chk;
--   ALTER TABLE participants DROP COLUMN IF EXISTS competition_status,
--     DROP COLUMN IF EXISTS prize_eligible, DROP COLUMN IF EXISTS status_updated_at;
--   (La app tolera su ausencia: las lecturas usan to_jsonb(p) ->> 'competition_status'
--    y prize_eligible con valores por defecto 'active' / true.)
-- ============================================================================

ALTER TABLE participants ADD COLUMN IF NOT EXISTS competition_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE participants ADD COLUMN IF NOT EXISTS prize_eligible BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE participants ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'participants_competition_status_chk') THEN
    ALTER TABLE participants ADD CONSTRAINT participants_competition_status_chk
      CHECK (competition_status IN ('active', 'withdrawn', 'suspended', 'disqualified'))
      NOT VALID;
  END IF;
END
$$;

ALTER TABLE participants VALIDATE CONSTRAINT participants_competition_status_chk;

CREATE TABLE IF NOT EXISTS participant_sanctions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES participants(id),
  kind           TEXT NOT NULL CHECK (kind IN ('warning', 'suspension', 'prize_forfeit', 'disqualification')),
  -- Información sensible: solo uso administrativo. No se expone en APIs públicas.
  reason         TEXT NOT NULL,
  starts_at      TIMESTAMPTZ,
  ends_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS participant_sanctions_participant_idx ON participant_sanctions (participant_id);

CREATE TABLE IF NOT EXISTS prize_draws (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category              TEXT NOT NULL,
  -- Identificador del periodo del torneo (inicio|fin ISO), para no mezclar ediciones.
  event_key             TEXT NOT NULL,
  -- Candidatos empatados en el primer lugar: [{ "gameName", "tagLine", "alias", "value" }].
  candidates            JSONB NOT NULL,
  winner_game_name      TEXT NOT NULL,
  winner_tag_line       TEXT NOT NULL,
  -- Método y evidencia verificable (p. ej. semilla pública + algoritmo, acta, enlace al video).
  method                TEXT NOT NULL,
  verification          TEXT NOT NULL,
  drawn_at              TIMESTAMPTZ NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category, event_key)
);
