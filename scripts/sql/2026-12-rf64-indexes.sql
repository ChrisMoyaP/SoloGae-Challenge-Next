-- ============================================================================
-- RF-64 — Índices detectados en la revisión del código del ciclo 1.
--
-- Estado: APLICADA SOLO en la rama Neon `testing` (verificada). NO aplicada en producción.
--
-- 1. match_participants (participant_id, game_start_timestamp): casi todas las consultas
--    (historial, desafíos, ranking, ingesta) filtran por participante y periodo; la única
--    clave existente empieza por match_id y no sirve para esos filtros.
-- 2. participants (LOWER(game_name), LOWER(tag_line)) UNIQUE: Riot no distingue mayúsculas
--    en el Riot ID; la app ya busca y deduplica sin mayúsculas, pero la base lo permitía.
--    También acelera las búsquedas LOWER(...) del perfil y del importador.
--
-- Idempotente (IF NOT EXISTS) y no destructiva.
-- ANTES de aplicarla en producción, comprobar que no haya duplicados sin mayúsculas
-- (si devuelve filas, resolverlas manualmente; el índice único fallaría):
--   SELECT LOWER(game_name), LOWER(tag_line), COUNT(*) FROM participants
--    GROUP BY 1, 2 HAVING COUNT(*) > 1;
-- En producción con tráfico, preferir CREATE INDEX CONCURRENTLY (fuera de una transacción).
-- Reversión: DROP INDEX IF EXISTS match_participants_pid_ts_idx, participants_riot_id_ci;
-- ============================================================================

CREATE INDEX IF NOT EXISTS match_participants_pid_ts_idx
  ON match_participants (participant_id, game_start_timestamp);

CREATE UNIQUE INDEX IF NOT EXISTS participants_riot_id_ci
  ON participants (LOWER(game_name), LOWER(tag_line));
