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

`reset-sologae2.sql` **no es una migración**: es el reinicio manual y destructivo documentado en
`help/procedures/reset-sologae2.md`. Nunca se incluye en la lista ni se ejecuta automáticamente.

## Diferencias intencionales

- Las restricciones `CHECK` con `NOT VALID` + `VALIDATE` (`participants_region_chk`,
  `participants_competition_status_chk`) solo están en los scripts: necesitan verificar su
  existencia antes de crearse (bloque `DO $$`).

## Reglas

- Todo es idempotente (`IF NOT EXISTS`) y no destructivo: sin `DROP`, `TRUNCATE`, `DELETE` ni `UPDATE`.
- Nada se ejecuta en producción desde este repositorio. Para producción: respaldo, revisión y
  autorización administrativa, aplicando los archivos en el orden indicado.
- Un cambio de esquema nuevo se agrega en ambos lugares (setup y un archivo nuevo al final de la
  lista); la prueba de consistencia falla si se olvida uno.

## Hallazgo pendiente de decisión administrativa

`reset-sologae2.sql` ejecuta `TRUNCATE ... participants` **sin** `CASCADE`. Postgres rechaza ese
`TRUNCATE` si otra tabla referencia `participants` y no está en la misma sentencia: ya ocurre con
`participant_sanctions` (RF-71) y ocurrirá con `participant_sync_status` (RF-75). No se modificó el
script (es destructivo y su uso requiere autorización); si se vuelve a usar, debe incluir esas
tablas en el `TRUNCATE` después de revisarlo.
