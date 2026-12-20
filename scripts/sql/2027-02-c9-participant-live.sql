-- Ciclo 9 — Estado vivo por participante, escrito SOLO por los trabajos programados y leído por el sitio.
-- Motivo: las páginas públicas (Inicio, Ranking, Perfil, Desafíos, Predicción, estadísticas) consultaban
-- Riot por cada recarga (rango y "en partida"). Desde el ciclo 9 leen esta tabla y Riot solo se consulta
-- desde la ingesta/snapshots (presupuesto controlado). Sin esta tabla el sitio muestra el último rango
-- guardado en rank_snapshots y ningún "en partida" (no vuelve a consultar Riot).
-- Aditiva e idempotente.
CREATE TABLE IF NOT EXISTS participant_live_status (
  participant_id   UUID PRIMARY KEY REFERENCES participants(id),
  tier             TEXT,
  rank             TEXT,
  lp               INTEGER,
  wins             INTEGER,
  losses           INTEGER,
  rank_checked_at  TIMESTAMPTZ,
  in_game          BOOLEAN NOT NULL DEFAULT false,
  game_id          TEXT,
  game             JSONB,
  live_checked_at  TIMESTAMPTZ,
  recheck_until    TIMESTAMPTZ,
  listed_at        TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
