-- Ciclo 9 — Cómo terminó cada partida para el participante (Riot Match V5): rendición, remake y AFK propio o
-- de un compañero. Se guarda el dato de Riot; la regla de la racha se calcula al leer (src/lib/matchRules.ts).
-- NULL = no registrado (partidas ingeridas antes de esta columna): se tratan como derrotas normales.
-- Aplicar ANTES de desplegar el código que la usa. Aditiva e idempotente.
-- Reversión: ALTER TABLE match_participants DROP COLUMN IF EXISTS end_context;
ALTER TABLE match_participants ADD COLUMN IF NOT EXISTS end_context JSONB;
