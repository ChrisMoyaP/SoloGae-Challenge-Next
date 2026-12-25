import { NextRequest, NextResponse } from "next/server"
import sql from "@/lib/db"
import { isBearerAuthorized } from "@/lib/adminAuth"

// Crea/migra el esquema de forma idempotente. NO inserta participantes (la carga de
// participantes se hará por un proceso separado) y NO borra datos: el reinicio de la
// base se hace solo con scripts/sql/reset-sologae2.sql, nunca desde la app.
// Requiere Authorization: Bearer <SNAPSHOT_SECRET>; si el secreto no está configurado
// responde 401 (falla cerrado).
export async function GET(req: NextRequest) {
  if (!isBearerAuthorized(req, [process.env.SNAPSHOT_SECRET])) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Crear tabla si no existe
  await sql`
    CREATE TABLE IF NOT EXISTS participants (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      game_name        TEXT NOT NULL,
      tag_line         TEXT NOT NULL,
      alias            TEXT NOT NULL,
      twitch_username  TEXT,
      active           BOOLEAN DEFAULT true,
      created_at       TIMESTAMP DEFAULT NOW(),
      UNIQUE (game_name, tag_line)
    )
  `

  // Crear tabla de snapshots de rank
  await sql`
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
    )
  `

  // Cachear el PUUID resuelto de Riot para no repetir la llamada a account/v1 en cada ingesta
  await sql`ALTER TABLE participants ADD COLUMN IF NOT EXISTS puuid TEXT`

  // RF-02: servidor (plataforma Riot) del participante. Los existentes quedan en LA2.
  await sql`ALTER TABLE participants ADD COLUMN IF NOT EXISTS region TEXT NOT NULL DEFAULT 'LA2'`

  // Historial de partidas por participante (para Tops, Coincidencias, Duelos, Racha, etc.)
  await sql`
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
    )
  `

  // Ciclo 9: cómo terminó la partida (rendición, AFK). Ver scripts/sql/2027-02-c9-match-end-context.sql.
  await sql`ALTER TABLE match_participants ADD COLUMN IF NOT EXISTS end_context JSONB`

  // RF-64 (auditoría): índices para consultas por participante/periodo y Riot ID sin mayúsculas.
  // Ver scripts/sql/2026-12-rf64-indexes.sql (comprobar duplicados antes en producción).
  await sql`CREATE INDEX IF NOT EXISTS match_participants_pid_ts_idx ON match_participants (participant_id, game_start_timestamp)`
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS participants_riot_id_ci ON participants (LOWER(game_name), LOWER(tag_line))`

  // RF-71: estado competitivo y derecho a premios (separados de `active`), sanciones privadas
  // y registro de sorteos (RF-72). Ver scripts/sql/2026-12-rf71-participant-status.sql.
  await sql`ALTER TABLE participants ADD COLUMN IF NOT EXISTS competition_status TEXT NOT NULL DEFAULT 'active'`
  await sql`ALTER TABLE participants ADD COLUMN IF NOT EXISTS prize_eligible BOOLEAN NOT NULL DEFAULT true`
  await sql`ALTER TABLE participants ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ`
  await sql`
    CREATE TABLE IF NOT EXISTS participant_sanctions (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      participant_id UUID NOT NULL REFERENCES participants(id),
      kind           TEXT NOT NULL CHECK (kind IN ('warning', 'suspension', 'prize_forfeit', 'disqualification')),
      reason         TEXT NOT NULL,
      starts_at      TIMESTAMPTZ,
      ends_at        TIMESTAMPTZ,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS prize_draws (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      category         TEXT NOT NULL,
      event_key        TEXT NOT NULL,
      candidates       JSONB NOT NULL,
      winner_game_name TEXT NOT NULL,
      winner_tag_line  TEXT NOT NULL,
      method           TEXT NOT NULL,
      verification     TEXT NOT NULL,
      drawn_at         TIMESTAMPTZ NOT NULL,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (category, event_key)
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS participant_sanctions_participant_idx ON participant_sanctions (participant_id)`

  // RF-75: registro de sincronización por participante. Ver scripts/sql/2026-12-rf75-participant-sync.sql.
  await sql`
    CREATE TABLE IF NOT EXISTS participant_sync_status (
      participant_id  UUID PRIMARY KEY REFERENCES participants(id),
      last_attempt_at TIMESTAMPTZ NOT NULL,
      last_success_at TIMESTAMPTZ,
      last_error      TEXT CHECK (last_error IS NULL OR last_error IN ('puuid_unresolved', 'list_failed', 'detail_pending', 'save_failed', 'unexpected')),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS participant_sync_status_success_idx ON participant_sync_status (last_success_at)`
  // Ciclo 6 (RF-C6-14/15): cierre del torneo y resultados definitivos.
  // Ver scripts/sql/2026-12-c6-tournament-closure.sql.
  await sql`
    CREATE TABLE IF NOT EXISTS tournament_closures (
      event_key    TEXT PRIMARY KEY,
      status       TEXT NOT NULL DEFAULT 'capturing' CHECK (status IN ('capturing', 'approved')),
      event_end    TIMESTAMPTZ NOT NULL,
      started_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      approved_at  TIMESTAMPTZ,
      approved_by  TEXT,
      CHECK (status <> 'approved' OR (approved_at IS NOT NULL AND approved_by IS NOT NULL))
    )
  `
  await sql`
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
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS tournament_results (
      event_key     TEXT PRIMARY KEY REFERENCES tournament_closures(event_key),
      computed_at   TIMESTAMPTZ NOT NULL,
      payload       JSONB NOT NULL,
      payload_hash  TEXT NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS tournament_final_standings_status_idx ON tournament_final_standings (event_key, status)`
  // Ciclo 7: ver scripts/sql/2027-01-c7-scheduled-jobs.sql.
  await sql`
    CREATE TABLE IF NOT EXISTS scheduled_job_leases (
      job          TEXT PRIMARY KEY CHECK (job IN ('ingest', 'snapshot')),
      run_id       TEXT NOT NULL,
      lease_until  TIMESTAMPTZ NOT NULL,
      acquired_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS scheduled_job_runs (
      run_id       TEXT PRIMARY KEY,
      job          TEXT NOT NULL CHECK (job IN ('ingest', 'snapshot')),
      source       TEXT NOT NULL,
      status       TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed', 'incomplete')),
      started_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      finished_at  TIMESTAMPTZ,
      lease_until  TIMESTAMPTZ NOT NULL,
      error_code   TEXT,
      summary      JSONB
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS scheduled_job_runs_job_started_idx ON scheduled_job_runs (job, started_at)`
  await sql`
    CREATE TABLE IF NOT EXISTS scheduled_job_alerts (
      alert_key          TEXT PRIMARY KEY,
      state              TEXT NOT NULL CHECK (state IN ('firing', 'resolved')),
      first_detected_at  TIMESTAMPTZ NOT NULL,
      last_sent_at       TIMESTAMPTZ,
      resolved_at        TIMESTAMPTZ,
      occurrences        INTEGER NOT NULL DEFAULT 1,
      detail             TEXT,
      updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  // Ciclo 7: ver scripts/sql/2027-01-c7-rank-captures.sql.
  await sql`
    CREATE TABLE IF NOT EXISTS rank_snapshot_captures (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      participant_id  UUID NOT NULL REFERENCES participants(id),
      event_key       TEXT NOT NULL,
      slot            TIMESTAMPTZ NOT NULL,
      captured_at     TIMESTAMPTZ NOT NULL,
      tier            TEXT NOT NULL,
      rank            TEXT NOT NULL,
      lp              INTEGER NOT NULL,
      rank_value      INTEGER NOT NULL,
      wins            INTEGER NOT NULL,
      losses          INTEGER NOT NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (participant_id, slot)
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS rank_snapshot_captures_event_slot_idx ON rank_snapshot_captures (event_key, slot)`
  await sql`ALTER TABLE participant_sync_status ADD COLUMN IF NOT EXISTS last_snapshot_at TIMESTAMPTZ`
  await sql`ALTER TABLE participant_sync_status ADD COLUMN IF NOT EXISTS last_snapshot_error TEXT CHECK (last_snapshot_error IS NULL OR last_snapshot_error IN ('unranked', 'riot_failed', 'puuid_unresolved', 'save_failed'))`
  await sql`ALTER TABLE participant_sync_status ADD COLUMN IF NOT EXISTS baseline_status TEXT CHECK (baseline_status IS NULL OR baseline_status IN ('pending', 'captured', 'needs_review', 'error'))`
  await sql`ALTER TABLE participant_sync_status ADD COLUMN IF NOT EXISTS pending_matches INTEGER NOT NULL DEFAULT 0`
  // Ciclo 7: ver scripts/sql/2027-01-c7-baseline-pool.sql.
  await sql`
    CREATE TABLE IF NOT EXISTS tournament_baselines (
      event_key       TEXT NOT NULL,
      participant_id  UUID NOT NULL REFERENCES participants(id),
      status          TEXT NOT NULL CHECK (status IN ('pending', 'captured', 'needs_review', 'error')),
      captured_at     TIMESTAMPTZ,
      tier            TEXT,
      rank            TEXT,
      lp              INTEGER,
      wins            INTEGER,
      losses          INTEGER,
      rank_value      INTEGER,
      reason          TEXT,
      evidence        TEXT,
      attempts        INTEGER NOT NULL DEFAULT 0,
      approved_at     TIMESTAMPTZ,
      approved_by     TEXT,
      locked          BOOLEAN NOT NULL DEFAULT false,
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (event_key, participant_id),
      CHECK (NOT locked OR (status = 'captured' AND approved_at IS NOT NULL AND approved_by IS NOT NULL))
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS tournament_pool (
      event_key     TEXT PRIMARY KEY,
      participants  INTEGER NOT NULL CHECK (participants >= 0),
      entry_fee     INTEGER NOT NULL CHECK (entry_fee > 0),
      total         BIGINT NOT NULL CHECK (total >= 0),
      frozen_at     TIMESTAMPTZ NOT NULL,
      frozen_by     TEXT NOT NULL,
      method        TEXT NOT NULL,
      notes         TEXT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  // Las restricciones CHECK de region y competition_status (con NOT VALID + VALIDATE) se aplican
  // con los scripts de scripts/sql/, que verifican su existencia antes de crearlas.
  // RF-78: el orden y la equivalencia con scripts/sql están en docs/MIGRACIONES.md y se verifican
  // en app/api/setup/schemaConsistency.test.ts.

  // Ciclo 8: ver scripts/sql/2027-02-c8-stream-url.sql (enlace de streaming genérico; twitch_username se conserva;
  // el CHECK del formato, como los de RF-02/RF-71, solo está en la migración).
  await sql`ALTER TABLE participants ADD COLUMN IF NOT EXISTS stream_url TEXT`
  // Ciclo 9: ver scripts/sql/2027-02-c9-participant-live.sql (rango y "en partida" escritos por los trabajos).
  await sql`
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
    )
  `
  // Ciclo 9: ver scripts/sql/2027-02-c9-riot-budget.sql (presupuesto de Riot compartido, reserva atómica).
  await sql`
    CREATE TABLE IF NOT EXISTS riot_request_budget (
      host        TEXT NOT NULL,
      bucket      TIMESTAMPTZ NOT NULL,
      used        INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (host, bucket)
    )
  `
  return NextResponse.json({ message: "Esquema verificado (idempotente). No se insertaron datos." })
}
