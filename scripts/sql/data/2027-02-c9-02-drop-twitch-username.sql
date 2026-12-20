-- Ciclo 9 — ELIMINACIÓN DE twitch_username (cambio destructivo, separado del traspaso de datos).
-- Ejecutar SOLO después de:
--   a) aplicar 2027-01-c9-01-stream-url-backfill.sql y que su verificación (paso 4) devuelva 0 filas;
--   b) desplegar la versión de la aplicación del ciclo 9 (ya no lee ni escribe twitch_username);
--   c) comprobar el sitio en producción (ranking, Inicio, Multistream, perfiles, importación CSV).
-- El bloque se niega a eliminar la columna si quedan datos sin traspasar o falta el respaldo. Idempotente.
DO $$
DECLARE
  markers integer;
  pending integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'participants' AND column_name = 'twitch_username'
  ) THEN
    RAISE NOTICE 'twitch_username ya no existe: nada que hacer.';
    RETURN;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_name = 'participants_c9_backup'
  ) THEN
    RAISE EXCEPTION 'Falta el respaldo participants_c9_backup: aplica primero 2027-01-c9-01-stream-url-backfill.sql.';
  END IF;
  SELECT count(*) INTO markers FROM participants WHERE upper(btrim(twitch_username)) = 'RETIRADO';
  SELECT count(*) INTO pending FROM participants
    WHERE twitch_username IS NOT NULL AND btrim(twitch_username) <> '' AND stream_url IS NULL;
  IF markers > 0 OR pending > 0 THEN
    RAISE EXCEPTION 'No se elimina twitch_username: % marcadores RETIRADO y % usuarios sin stream_url.', markers, pending;
  END IF;
  ALTER TABLE participants DROP COLUMN twitch_username;
END $$;
