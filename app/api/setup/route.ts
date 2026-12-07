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
  // Las restricciones CHECK de region y competition_status (con NOT VALID + VALIDATE) se aplican
  // con los scripts de scripts/sql/, que verifican su existencia antes de crearlas.
  // RF-78: el orden y la equivalencia con scripts/sql están en docs/MIGRACIONES.md y se verifican
  // en app/api/setup/schemaConsistency.test.ts.

  return NextResponse.json({ message: "Esquema verificado (idempotente). No se insertaron datos." })
}
