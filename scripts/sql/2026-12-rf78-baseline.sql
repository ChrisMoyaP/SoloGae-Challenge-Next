-- ============================================================================
-- RF-78 — Esquema base de SoloGae (participants, rank_snapshots, match_participants).
--
-- Estado: PROPUESTA documental. No aplicada por este ciclo en ningún entorno.
--
-- Hasta ahora estas tablas solo existían en /api/setup. Este archivo permite reconstruir una
-- base vacía (p. ej. la rama Neon `testing`) solo con scripts/sql, en el orden documentado en
-- docs/MIGRACIONES.md. Es idéntico a lo que crea /api/setup y, sobre una base existente, no hace
-- nada (todo es IF NOT EXISTS). No modifica ni elimina datos.
--
-- Idempotente y no destructiva. Debe ejecutarse PRIMERO.
-- ============================================================================

CREATE TABLE IF NOT EXISTS participants (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_name        TEXT NOT NULL,
  tag_line         TEXT NOT NULL,
  alias            TEXT NOT NULL,
  twitch_username  TEXT,
  active           BOOLEAN DEFAULT true,
  created_at       TIMESTAMP DEFAULT NOW(),
  UNIQUE (game_name, tag_line)
);

CREATE TABLE IF NOT EXISTS rank_snapshots (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID REFERENCES participants(id),
  tier           TEXT NOT NULL,
  rank           TEXT NOT NULL,
  lp             INTEGER NOT NULL,
  rank_value     INTEGER NOT NULL,
  snapshot_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at     TIMESTAMP DEFAULT NOW(),
  UNIQUE (participant_id, snapshot_date)
);

-- PUUID resuelto de Riot (RF-79: se reutiliza y no se vuelve a consultar por Riot ID).
ALTER TABLE participants ADD COLUMN IF NOT EXISTS puuid TEXT;

CREATE TABLE IF NOT EXISTS match_participants (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id              TEXT NOT NULL,
  participant_id        UUID REFERENCES participants(id),
  game_start_timestamp  BIGINT NOT NULL,
  game_duration         INTEGER NOT NULL,
  champion_name         TEXT NOT NULL,
  win                   BOOLEAN NOT NULL,
  kills                 INTEGER NOT NULL,
  deaths                INTEGER NOT NULL,
  assists               INTEGER NOT NULL,
  team_id               INTEGER NOT NULL,
  team_position         TEXT,
  total_minions_killed  INTEGER NOT NULL DEFAULT 0,
  kill_participation    DOUBLE PRECISION,
  damage_per_minute     DOUBLE PRECISION,
  keystone_id           INTEGER,
  item0 INTEGER, item1 INTEGER, item2 INTEGER,
  item3 INTEGER, item4 INTEGER, item5 INTEGER,
  participants_json     JSONB NOT NULL,
  created_at            TIMESTAMP DEFAULT NOW(),
  UNIQUE (match_id, participant_id)
);
