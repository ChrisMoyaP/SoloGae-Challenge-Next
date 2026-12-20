-- Ciclo 9 — MIGRACIÓN DE DATOS (no de estructura): traspaso de twitch_username a stream_url y conversión
-- del marcador histórico 'RETIRADO' al estado competitivo. Se aplica UNA vez, después de las migraciones de
-- estructura (scripts/sql/*.sql, hasta 2027-02-c8-stream-url.sql). Idempotente: repetirla no cambia nada.
-- Producción: solo la organización, con respaldo previo (docs/SALIDA_PRODUCCION.md §4). En el editor SQL de
-- Neon puede ejecutarse completa dentro de BEGIN; ... COMMIT; (ver la verificación del paso 4 antes del COMMIT).

-- 1) Respaldo de las columnas afectadas (permite revertir sin restaurar toda la base). No se sobrescribe si ya existe.
CREATE TABLE IF NOT EXISTS participants_c9_backup AS
  SELECT id, alias, game_name, tag_line, twitch_username, stream_url, competition_status, status_updated_at,
         now() AS backed_up_at
  FROM participants;

-- 2) 'RETIRADO' → competition_status = 'withdrawn' (un descalificado o ya retirado conserva su estado).
UPDATE participants
SET competition_status = 'withdrawn', status_updated_at = now()
WHERE upper(btrim(twitch_username)) = 'RETIRADO'
  AND competition_status NOT IN ('withdrawn', 'disqualified');

-- El marcador ya está representado por el estado: se limpia (el respaldo lo conserva).
UPDATE participants
SET twitch_username = NULL
WHERE upper(btrim(twitch_username)) = 'RETIRADO'
  AND competition_status IN ('withdrawn', 'disqualified');

-- 3) Usuario de Twitch → enlace canónico (acepta usuario, @usuario o enlace del canal). Nunca sobrescribe un
--    stream_url existente. Los valores que no son un usuario válido se dejan tal cual para revisión manual.
UPDATE participants AS p
SET stream_url = 'https://www.twitch.tv/' || c.login
FROM (
  SELECT id, regexp_replace(lower(btrim(twitch_username)), '^(https?://)?((www|m)\.)?twitch\.tv/|^@|/+$', '', 'g') AS login
  FROM participants
  WHERE twitch_username IS NOT NULL AND stream_url IS NULL
) AS c
WHERE p.id = c.id
  AND c.login ~ '^[a-z0-9_]{4,25}$';

-- 4) Verificación (debe devolver 0 filas). Filas devueltas = revisar a mano antes de eliminar twitch_username.
SELECT id, alias, twitch_username, stream_url, competition_status
FROM participants
WHERE (twitch_username IS NOT NULL AND btrim(twitch_username) <> '' AND stream_url IS NULL)
   OR upper(btrim(coalesce(twitch_username, ''))) = 'RETIRADO';
