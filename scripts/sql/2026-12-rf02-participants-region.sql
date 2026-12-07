-- ============================================================================
-- RF-02 / RF-64 — Servidor (plataforma Riot) de cada participante.
--
-- Estado: APLICADA SOLO en la rama Neon `testing` (verificada, RF-64, 2026-12-06).
--         NO aplicada en producción: requiere autorización y respaldo previo.
--
-- Propiedades revisadas (RF-64):
-- - Idempotente: ADD COLUMN IF NOT EXISTS; la restricción se crea solo si no existe.
-- - No destructiva: no borra columnas, filas ni restricciones.
-- - Compatible: los participantes existentes quedan en 'LA2' (LAS), el comportamiento
--   actual. En Postgres ≥ 11 agregar una columna con DEFAULT constante es solo de
--   metadatos (no reescribe la tabla ni la bloquea de forma prolongada).
-- - La restricción CHECK coincide con PLATFORM_IDS de src/constants/regions.ts. Se crea
--   NOT VALID y luego se valida, para no bloquear escrituras durante la validación.
-- - Unicidad: ya existe UNIQUE (game_name, tag_line). El Riot ID es global, así que evita
--   duplicados también entre regiones. El importador además compara sin mayúsculas.
--
-- Aplicación (testing):  node scripts/testing-db/apply-migrations.mjs
--   (verifica el destino antes de escribir; aborta si no es la rama de pruebas).
-- Aplicación (producción, manual y autorizada): ejecutar este archivo en la consola SQL de
--   Neon sobre la rama production, después de crear un respaldo (branch de respaldo).
-- Validación:
--   SELECT column_name, data_type, column_default, is_nullable FROM information_schema.columns
--    WHERE table_name = 'participants' AND column_name = 'region';
--   SELECT conname, convalidated FROM pg_constraint WHERE conname = 'participants_region_chk';
-- Reversión (solo si no hay participantes fuera de LAS que dependan de la columna):
--   ALTER TABLE participants DROP CONSTRAINT IF EXISTS participants_region_chk;
--   ALTER TABLE participants DROP COLUMN IF EXISTS region;
--   (La app sigue funcionando sin la columna: las lecturas usan to_jsonb(p) ->> 'region'.)
-- ============================================================================

ALTER TABLE participants ADD COLUMN IF NOT EXISTS region TEXT NOT NULL DEFAULT 'LA2';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'participants_region_chk') THEN
    ALTER TABLE participants ADD CONSTRAINT participants_region_chk
      CHECK (region IN ('LA2','LA1','NA1','BR1','EUW1','EUN1','TR1','RU','ME1','KR','JP1','OC1','SG2','TW2','VN2'))
      NOT VALID;
  END IF;
END
$$;

ALTER TABLE participants VALIDATE CONSTRAINT participants_region_chk;
