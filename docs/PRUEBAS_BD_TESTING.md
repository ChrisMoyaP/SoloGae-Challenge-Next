# Pruebas con base de datos real (rama Neon `testing`) — RF-64

Las pruebas `@db` ejecutan consultas reales contra una **rama Neon exclusiva de pruebas**. Nunca
contra producción. Si el destino no se puede verificar, las pruebas se **omiten** (no fallan ni se
conectan a otro sitio).

## 1. Configuración (una sola vez, por la persona responsable)

1. Crear en Neon una rama `testing` a partir del esquema de producción (sin datos o con datos
   ficticios). Usar su cadena **pooled**.
2. Guardar la cadena en `.env.local` como `E2E_DATABASE_URL`. No pegarla en código, documentos,
   tickets ni capturas. Nunca usar el prefijo `NEXT_PUBLIC_`.
3. Verificar el destino (solo lectura, no imprime la cadena):

   ```bash
   pnpm db:verify
   ```

## 2. Cómo se verifica el destino (falla cerrado)

`scripts/testing-db/connection.mjs` + `tests/db/neonTarget.ts`:

1. **Local:** `E2E_DATABASE_URL` debe existir, ser un host `*.neon.tech` y su *endpoint*
   (primera etiqueta del host, sin `-pooler`) debe ser **distinto** del de `DATABASE_URL`
   (producción). Credenciales distintas sobre el mismo endpoint **no** cuentan como aislamiento.
   No se conecta a producción para comparar.
2. **Servidor:** se consulta `current_setting('neon.endpoint_id')` y `neon.branch_id` en la base de
   pruebas y se exige que coincidan con el endpoint esperado.
3. Solo entonces `tests/db/setup.ts` asigna `DATABASE_URL = E2E_DATABASE_URL` dentro del proceso de
   pruebas y marca `SOLOGAE_DB_VERIFIED=1`. En cualquier otro caso `DATABASE_URL` apunta a un host
   `.invalid` que nunca resuelve.

Los mensajes y reportes muestran el endpoint abreviado (`ep-…-xxxx`), nunca usuario, contraseña ni
cadena completa.

## 3. Migraciones en `testing`

```bash
pnpm db:migrate:testing
```

Aplica, en orden y de forma idempotente (repetibles sin efecto), solo tras verificar el destino:

| Archivo | Cambio |
|---|---|
| `scripts/sql/2026-12-rf02-participants-region.sql` | Columna `region` + `CHECK` con las plataformas admitidas |
| `scripts/sql/2026-12-rf71-participant-status.sql` | `competition_status`, `prize_eligible`, `status_updated_at`, tablas `participant_sanctions` y `prize_draws` |
| `scripts/sql/2026-12-rf64-indexes.sql` | Índice `(participant_id, game_start_timestamp)` y único `LOWER(game_name), LOWER(tag_line)` |

En **producción** no se ejecutan desde aquí: cada archivo documenta la comprobación previa
(duplicados de Riot ID), la validación y la reversión. Debe aplicarlas la administración.

## 4. Ejecutar las pruebas

```bash
pnpm test:db
```

- Configuración: `vitest.db.config.mts` (archivos `tests/db/**/*.db.test.ts`, sin paralelismo,
  periodo ficticio 23-nov → 1-dic-2026).
- `fetch` externo bloqueado salvo `*.neon.tech`: ninguna prueba llama a Riot ni a Twitch.
- `pnpm test` (unitarias) **excluye** estas pruebas.

| Archivo | Cubre |
|---|---|
| `tests/db/import.db.test.ts` | Importador CSV (RF-62): 401, CSV inválido, multirregión, duplicados, idempotencia, índice único sin mayúsculas, `CHECK` de región |
| `tests/db/tournament.db.test.ts` | Persistencia multirregión y esquema, idempotencia de inserción de partidas, `/api/challenges` (seis categorías, umbral 100/101, retirados y descalificados), `/api/player/history`, partidas recuperadas retroactivamente, `/api/stats/tops`, registro inmutable del sorteo de El Constante |
| `tests/db/neonTarget.test.ts` | (unitaria, sin red) identificación del destino, división de SQL e idempotencia de migraciones |

## 5. Datos ficticios y limpieza

- Participantes: `game_name = zzt<runId><n>`, `tag_line = TST`, alias `[test] …`.
- Partidas: `match_id = TST1_…` (prefijo de plataforma inexistente).
- `cleanupTestData(runId)` borra **solo** filas que cumplen esos patrones (partidas, snapshots,
  sanciones, participantes) y el sorteo ficticio que registró la ejecución. No hay limpiezas generales.
- Al inicio de cada ejecución se eliminan restos de ejecuciones interrumpidas con el mismo patrón
  (incluidos sorteos del periodo ficticio cuyos candidatos son `zzt…`).

Comprobación de que no quedan datos ficticios (solo lectura, verifica el destino antes): `pnpm db:check-leftovers`.
Equivalente en SQL, en la rama `testing`:

```sql
SELECT COUNT(*) FROM participants WHERE game_name LIKE 'zzt%' AND tag_line = 'TST';
SELECT COUNT(*) FROM match_participants WHERE match_id LIKE 'TST1\_%';
```

## 6. Limitaciones conocidas

- El nombre de la rama Neon no se puede consultar sin `NEON_API_KEY`; se verifica el endpoint y el
  `branch_id`, que identifican la rama de forma única.
- El driver HTTP de Neon no admite transacciones interactivas: el aislamiento se basa en datos
  identificados por ejecución, no en *rollback*.
