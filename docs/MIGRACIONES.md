# Migraciones de esquema — orden y equivalencia (RF-78)

El esquema se define en dos lugares que deben coincidir:

- `app/api/setup/route.ts`: verificación idempotente del esquema (protegida con `SNAPSHOT_SECRET`).
- `scripts/sql/*.sql`: migraciones revisables, aplicables a mano o con `pnpm db:migrate:testing`
  (solo rama Neon `testing` verificada; `scripts/testing-db/apply-migrations.mjs`).

`app/api/setup/schemaConsistency.test.ts` comprueba (sin conectarse a ninguna base) que ambos
crean las mismas tablas, columnas e índices, que el orden es aplicable y que no hay operaciones
destructivas.

## Orden

| # | Archivo | Contenido | Estado |
|---|---|---|---|
| 1 | `2026-12-rf78-baseline.sql` | `participants`, `rank_snapshots`, `match_participants`, columna `puuid` | Nueva (documenta el esquema que antes solo existía en `/api/setup`). Sobre una base existente no cambia nada. |
| 2 | `2026-12-rf02-participants-region.sql` | Columna `region` + `CHECK participants_region_chk` | Existente |
| 3 | `2026-12-rf71-participant-status.sql` | `competition_status`, `prize_eligible`, `status_updated_at`, `CHECK`, `participant_sanctions`, `prize_draws` | Existente |
| 4 | `2026-12-rf64-indexes.sql` | Índices `match_participants_pid_ts_idx`, `participants_riot_id_ci` | Existente |
| 5 | `2026-12-rf75-participant-sync.sql` | Tabla `participant_sync_status` | Nueva (RF-75). **Pendiente de aplicar.** La aplicación funciona sin ella. |
| 6 | `2026-12-c6-tournament-closure.sql` | Tablas `tournament_closures`, `tournament_final_standings`, `tournament_results` e índice `tournament_final_standings_status_idx` | Nueva (ciclo 6, RF-C6-14/15). **Aplicada solo en `sologae-testing` (20-dic); pendiente en producción.** Sin ella el cierre figura "sin iniciar" y el sitio funciona como antes. Necesaria antes del cierre del 14-feb-2027. |
| 7 | `2027-01-c7-scheduled-jobs.sql` | Tablas `scheduled_job_leases` (lease atómico por trabajo), `scheduled_job_runs` (registro de ejecuciones) y `scheduled_job_alerts` (estado de alertas); índice `scheduled_job_runs_job_started_idx` | Nueva (ciclo 7, RF-C7-08). **Aplicada solo en `sologae-testing` (20-dic); pendiente en producción.** Sin ella los trabajos corren sin lease ni registro (como antes). Aplicar antes de activar los Cron Triggers del Worker. |
| 8 | `2027-01-c7-rank-captures.sql` | Tabla `rank_snapshot_captures` (UNIQUE `participant_id, slot`) e índice `rank_snapshot_captures_event_slot_idx`; columnas aditivas de `participant_sync_status`: `last_snapshot_at`, `last_snapshot_error`, `baseline_status`, `pending_matches` | Nueva (ciclo 7, RF-C7-03/07). **Aplicada solo en `sologae-testing` (20-dic); pendiente en producción.** |
| 9 | `2027-01-c7-baseline-pool.sql` | Tablas `tournament_baselines` (línea base, bloqueo tras aprobación) y `tournament_pool` (pozo congelado) | Nueva (ciclo 7, RF-C7-04/05). **Aplicada solo en `sologae-testing` (20-dic); pendiente en producción, necesaria antes del 15-ene-2027 21:00.** Sin ella el pozo se muestra calculado (participantes confirmados) y no se puede congelar. |
| 10 | `2027-02-c8-stream-url.sql` | Columna `participants.stream_url` (enlace canónico de Twitch, Kick o YouTube) y CHECK `participants_stream_url_chk`. Sin backfill: mientras sea NULL se usa `twitch_username` | Nueva (ciclo 8, RF-C8-02). **Aplicada solo en `sologae-testing`; pendiente en producción.** |
| 11 | `2027-02-c9-participant-live.sql` | Tabla `participant_live_status`: rango/LP actual y estado "en partida" por participante, escritos solo por los trabajos programados; el sitio los lee sin consultar Riot | Nueva (ciclo 9). **Aplicada solo en `sologae-testing`; pendiente en producción** (antes de activar el Worker). Sin ella el sitio muestra el último rango diario guardado. |
| 12 | `2027-02-c9-riot-budget.sql` | Tabla `riot_request_budget`: presupuesto de Riot por región y segundo, reservado de forma atómica antes de cada solicitud (compartido entre procesos e instancias) | Nueva (ciclo 9). **Aplicada solo en `sologae-testing`; pendiente en producción** (antes de activar el Worker). Sin ella el límite es por proceso. |
| 13 | `2027-02-c9-match-end-context.sql` | Columna `match_participants.end_context` (JSONB, opcional): cómo terminó la partida según Riot (rendición, remake, AFK propio o de un compañero). La usa la regla de Mejor Racha; NULL = no registrado, se trata como derrota normal | Nueva (ciclo 9). **Aplicada solo en `sologae-testing` / `revision-real` (25-dic); pendiente en producción: aplicar antes de desplegar el código que la usa, o la ingesta fallará** |

Ciclo 9: las 10 se aplicaron de nuevo en `sologae-testing` (20-dic), sin cambios. La secuencia de producción, el respaldo y la recuperación están en `docs/SALIDA_PRODUCCION.md` §4.

### Migraciones de datos (`scripts/sql/data/`, ciclo 9)

No forman parte de la lista anterior ni de `/api/setup`: modifican datos (`UPDATE`) o eliminan estructura (`DROP COLUMN`) y se aplican **una vez**, a mano, después del despliegue del ciclo 9.

| # | Archivo | Contenido |
|---|---|---|
| D1 | `2027-01-c9-01-stream-url-backfill.sql` | Respaldo `participants_c9_backup`; `RETIRADO` → `competition_status = 'withdrawn'`; usuario de Twitch → `stream_url` (sin sobrescribir); consulta de verificación (0 filas) |
| D2 | `2027-02-c9-02-drop-twitch-username.sql` | Elimina `participants.twitch_username` solo si existe el respaldo y no quedan datos sin traspasar |

Ambos son idempotentes y se ensayaron en `sologae-testing` (`tests/db/c9-stream-backfill.db.test.ts`, esquema temporal).

`reset-sologae2.sql` **no es una migración**: es el reinicio manual y destructivo documentado en
`help/procedures/reset-sologae2.md`. Nunca se incluye en la lista ni se ejecuta automáticamente.

## Diferencias intencionales

- Las restricciones `CHECK` con `NOT VALID` + `VALIDATE` (`participants_region_chk`,
  `participants_competition_status_chk`) solo están en los scripts: necesitan verificar su
  existencia antes de crearse (bloque `DO $$`).

## Reglas

- Todo es idempotente (`IF NOT EXISTS`) y no destructivo: sin `DROP`, `TRUNCATE`, `DELETE` ni `UPDATE` (las migraciones de datos van aparte, en `scripts/sql/data/`).
- Nada se ejecuta en producción desde este repositorio. Para producción: respaldo, revisión y
  autorización administrativa, aplicando los archivos en el orden indicado.
- Un cambio de esquema nuevo se agrega en ambos lugares (setup y un archivo nuevo al final de la
  lista); la prueba de consistencia falla si se olvida uno.

## Ciclo 7 — rama Neon aislada y orden de aplicación

Las tres migraciones `2027-01-c7-*.sql` (filas 7 a 9 de la tabla) se validan **primero en una rama Neon
aislada** (procedimiento completo en `docs/PRUEBAS_BD_TESTING.md` y `docs/CYCLE_6_VALIDACION_MANUAL.md` §2):

1. En Neon, crear una rama `testing` desde un proyecto de pruebas (nunca la rama de producción) y
   definir `E2E_DATABASE_URL` en el entorno local (no en `.env.local` de producción).
2. `pnpm db:verify`: confirma con el compute que el endpoint es el de pruebas y distinto de producción.
3. `pnpm db:migrate:testing`: aplica todas las migraciones en orden (incluidas las del ciclo 7). Es
   idempotente: puede repetirse.
4. `pnpm test:db`: ejecuta `tests/db/c7-automation.db.test.ts` (lease concurrente, registro de
   ejecuciones, UNIQUE de capturas, bloqueo de la línea base, pozo idempotente) junto con las demás
   pruebas `@db`. Sin `E2E_DATABASE_URL` verificada la suite se omite (queda PENDIENTE).
5. `pnpm db:check-leftovers`: sin restos de datos de prueba.

Producción (organización, con respaldo y autorización, **antes del 15-ene-2027 21:00**): aplicar en orden
`2027-01-c7-scheduled-jobs.sql`, `2027-01-c7-rank-captures.sql` y `2027-01-c7-baseline-pool.sql`, o llamar a
`GET /api/setup` (idempotente) con `SNAPSHOT_SECRET`. Hasta entonces la aplicación funciona como antes:
los trabajos corren sin lease ni registro y el pozo se muestra calculado.

**Estimación de `rank_snapshot_captures`** (una fila por participante y franja de 30 min; cálculo conservador con 32 días × 48
franjas = 1.536 franjas; ~170 B por fila + ~150 B de índices ≈ 320 B por fila, estimación ±30 %):

| Participantes | Filas | Almacenamiento aprox. |
|---|---|---|
| 15 | 23.040 | 7,4 MB |
| 20 | 30.720 | 9,8 MB |
| 30 | 46.080 | 14,7 MB |
| 50 | 76.800 | 24,6 MB |

Muy por debajo del límite del plan gratuito de Neon (0,5 GB por proyecto). `scheduled_job_runs` suma
~144 filas por día (≈ 4.600 en el torneo, < 3 MB con el resumen JSONB); `tournament_baselines` y
`tournament_pool` son despreciables.

## Hallazgo pendiente de decisión administrativa

`reset-sologae2.sql` ejecuta `TRUNCATE ... participants` **sin** `CASCADE`. Postgres rechaza ese
`TRUNCATE` si otra tabla referencia `participants` y no está en la misma sentencia: ya ocurre con
`participant_sanctions` (RF-71) y ocurrirá con `participant_sync_status` (RF-75) y, desde el ciclo 7, con `rank_snapshot_captures` y
`tournament_baselines` (y, desde el ciclo 9, `participant_live_status` y `riot_request_budget`). No se modificó el
script (es destructivo y su uso requiere autorización); si se vuelve a usar, debe incluir esas
tablas en el `TRUNCATE` después de revisarlo.
