-- Ciclo 8 (RF-C8-02) — Enlace de streaming genérico `participants.stream_url`.
--
-- Aditiva e idempotente. NO elimina `twitch_username` (se elimina en el ciclo 9, tras verificar producción).
-- - `stream_url` guarda el enlace canónico (https://www.twitch.tv/usuario, https://kick.com/usuario,
--   https://www.youtube.com/@usuario o https://www.youtube.com/channel/UC…). La plataforma se deriva del
--   enlace (parseStreamUrl); no hay columna de plataforma.
-- - Sin backfill (las migraciones no actualizan datos): mientras stream_url sea NULL, el código usa el
--   usuario de Twitch heredado (`resolveParticipantStream`). El importador escribe ambos campos.
-- - El marcador histórico 'RETIRADO' nunca pasa a `stream_url`: el retiro se identifica con
--   competition_status = 'withdrawn' (la organización lo fija por script; ver docs/PROCEDIMIENTOS_ADMIN.md).
-- Requiere 2026-12-rf71-participant-status.sql (columna competition_status).

ALTER TABLE participants ADD COLUMN IF NOT EXISTS stream_url TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'participants_stream_url_chk') THEN
    ALTER TABLE participants ADD CONSTRAINT participants_stream_url_chk
      CHECK (stream_url IS NULL OR (stream_url ~ '^https://(www\.twitch\.tv|kick\.com|www\.youtube\.com)/' AND length(stream_url) <= 120))
      NOT VALID;
  END IF;
END
$$;

ALTER TABLE participants VALIDATE CONSTRAINT participants_stream_url_chk;
