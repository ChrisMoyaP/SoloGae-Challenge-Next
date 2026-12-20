# Ciclo 7 — Informe: Automatización y estabilidad operativa

> **Estado: APROBADO por la organización (20-dic-2026).** Congelamiento del pozo validado manualmente; lease, recuperación y
> línea base validados con pruebas automatizadas. Los pendientes de configuración y validación productiva (§9, §10) pasan al Ciclo 9.
>
> 2026-12-20 · Rama `feature/speedrun`, **sin commit** (conserva los cambios del ciclo 6). Sin despliegues; migraciones
> aplicadas solo en el proyecto aislado `sologae-testing`; sin llamadas a servicios reales. Plan: `docs/CYCLE_7_PLAN.md`.

## 1. Resumen

El torneo puede operar 32 días sin intervención diaria cuando la organización active la automatización:

- Un Worker de Cloudflare (`sologae-scheduler`, plan gratuito) dispara la ingesta cada 15 min y los snapshots cada 30 min.
- Los endpoints protegidos de Vercel ejecutan esas tareas con un **lease atómico**, que también comparten las rutas antiguas.
- Se registran capturas de rango por franja, se captura y aprueba la **línea base**, y se **congela el pozo**
  (participantes confirmados × $15.000). Desaparece la variable `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`.
- Se respetan los límites de Riot, se registra cada ejecución y se envían alertas privadas.
- Todo queda **desactivado** en el repositorio: crons vacíos, migraciones sin aplicar y `vercel.json` sin cambios.

## 2. Implementación por requerimiento

| RF | Implementación |
|---|---|
| RF-C7-01 | `workers/sologae-scheduler/`: proyecto independiente (`package.json`, `tsconfig.json`, `wrangler.toml` con `name = "sologae-scheduler"`, `vitest.config.ts`). <br>• `scheduled()` elige la tarea por `event.cron` (`INGEST_CRON`/`SNAPSHOT_CRON`) y hace `POST {TARGET_BASE_URL}/api/jobs/{ingest\|snapshot}` con `Authorization: Bearer ${SCHEDULER_SECRET}` y `X-SoloGae-Source: scheduler`. <br>• Timeout con `AbortController` (290 s); clasifica 200/409/4xx/5xx, timeout y error de red. <br>• Logs JSON sin secretos; `fetch()` responde 404. <br>• Crons `*/15 * * * *` y `*/30 * * * *` comentados (`crons = []`). Sin acceso a Neon ni a Riot. Límites del plan gratuito: `docs/CLOUDFLARE_SCHEDULER.md` §5 |
| RF-C7-02 | `app/api/jobs/ingest/route.ts` (POST, `maxDuration` 300, margen de 30 s): `executeIngestJob` → `runScheduledJob` → `runIngestion` (sin cambios de reglas). <br>• Acepta `SCHEDULER_SECRET` o `SNAPSHOT_SECRET`; no acepta `CRON_SECRET` ni `ADMIN_CLOSURE_SECRET`. <br>• `getSchedulerSecret()` en `src/lib/adminAuth.ts`: ≥ 32 caracteres, distinto de los demás secretos; falla cerrado |
| RF-C7-03 | `app/api/jobs/snapshot/route.ts` + `src/lib/ops/snapshotJob.ts`. <br>• Snapshot diario idéntico al de `/api/snapshot` (mismo SQL; el día de inicio no se sobrescribe). <br>• Captura por franja de 30 min en `rank_snapshot_captures` (UNIQUE `participant_id, slot`; `captured_at` real). <br>• Usa el cliente de Riot limitado con deadline y re-resuelve el PUUID ante 400 (RF-79). <br>• No inventa franjas omitidas. Estimaciones de filas y almacenamiento: `docs/MIGRACIONES.md` |
| RF-C7-04 | `src/lib/ops/baseline.ts` + `tournament_baselines`. <br>• Estados `pending\|captured\|needs_review\|error`, con `captured_at` real (nunca 00:00). <br>• Una partida de cola 420 entre el inicio y la captura, o una partida previa que terminó después del inicio, da `needs_review`. <br>• Solo se reintentan `pending`/`error`; la resolución manual exige evidencia. <br>• La aprobación exige que todo esté `captured`, **bloquea** las filas y es idempotente. Separada del cierre. <br>• Endpoint: `app/api/admin/baseline` (`ADMIN_CLOSURE_SECRET`) |
| RF-C7-05 | `src/lib/ops/pool.ts` + `tournament_pool`. <br>• Pozo = confirmados × $15.000, con confirmado = `competition_status <> 'withdrawn'` y sin marcador `RETIRADO`. <br>• `freezePool`: protegido, idempotente, solo desde el inicio. <br>• `getPublicPool` lo entrega en `/api/challenges.pool` (servidor, caché 60 s). Lo usan Inicio, `/stats` y la distribución (`usePrizeDistribution`), y el cierre vía `resolveClosurePool`: `computeFinalResults` recibe el pozo congelado. <br>• Se eliminaron `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`, `CONFIRMED_PAYMENTS`, `mocks/data/payments.json`, el bloque DEMO de `next.config.ts` y la variable en `dev-mock.mjs`; `.env.example` no la tenía. <br>• Textos: "Pozo congelado" / "Pozo estimado", "participantes confirmados". Panel: "Congelar pozo" |
| RF-C7-06 | `src/lib/ingest/riotClient.ts`: ventanas `RIOT_RATE_LIMITS` (por defecto `20:1,100:120`) más el intervalo mínimo (1.300 ms). <br>• 429 con `Retry-After`; 5xx y timeout (10 s) con backoff exponencial. <br>• `RiotAuthError` (401/403) clasificado `riot_key_invalid` que aborta la ejecución; tope `RIOT_MAX_REQUESTS_PER_RUN`; contadores. <br>• `readRiotClientConfig`/`createJobRiotClient` son opt-in: `createRiotClient` sin opciones no cambia su comportamiento, así que el cierre y las pruebas existentes no cambian. Clave de desarrollo vs. producción y estimaciones por hora/día: `docs/CLOUDFLARE_SCHEDULER.md` §9 |
| RF-C7-07 | `participant_sync_status` + `last_snapshot_at`, `last_snapshot_error`, `baseline_status`, `pending_matches` (aditivas). <br>• Las escribe el snapshot y la ingesta (`recordPendingMatches`) con mejor esfuerzo: si falta la columna o la tabla, no se interrumpe el trabajo |
| RF-C7-08 | `scheduled_job_leases`, `scheduled_job_runs` y `scheduled_job_alerts`; `src/lib/ops/{service,alerts,status}.ts`; `GET /api/jobs/status` protegido. <br>• Alertas por Resend a `ALERT_EMAIL_TO`: 3 fallos seguidos, 4 ejecuciones sin completar o clave de Riot inválida 2 veces. <br>• Reenvío cada 6 h como máximo, correo consolidado y aviso de recuperación; los errores de BD aparecen en el detalle. <br>• Sin Resend configurado solo hay logs; un error aislado nunca genera correo |
| D6/D7 | Lease con un único `INSERT … ON CONFLICT (job) DO UPDATE … WHERE lease_until < now() RETURNING`. <br>• Liberación condicionada al `run_id`; expiración a los 360 s, con la ejecución cortada marcada `lease_expired`. <br>• `/api/ingest-matches` (cron de Vercel, fuente `vercel-cron`) y `/api/snapshot` (`legacy-route`) comparten el lease: si está ocupado responden 409. <br>• Sin tablas (42P01) se ejecuta sin lease durante la transición |
| RF-C7-09 | `scripts/admin/`: `lib.mjs`, `run-job.mjs`, `job-status.mjs`, `baseline.mjs`, `pool.mjs`, `sanction.mjs`, `draw.mjs` (reutiliza `draw-record`) y `closure.mjs` (envuelve `/api/admin/closure`). <br>• Verificación de destino: producción rechazada salvo `--production`; la BD solo admite la rama verificada con `connectVerifiedTestingDb`, o `ADMIN_DATABASE_URL` con `--production`. <br>• `--confirm` y `--actor` obligatorios para escribir; registro en `.admin-logs/`. <br>• Sanciones sin automatismos. Guía: `docs/PROCEDIMIENTOS_ADMIN.md` |
| RF-C7-10 | Ver §4. Soporte en simulación (repositorio en memoria) y `tests/db/c7-automation.db.test.ts` con `describe.runIf(dbVerified())`; procedimiento de la rama Neon aislada en `docs/MIGRACIONES.md` |
| RF-C7-11 | `docs/CONFIGURACION_CONTACTO.md`: alertas con el mismo Resend y remitente, independientes de `CONTACT_ENABLED`, más checklist. Checklist de activación: `docs/CLOUDFLARE_SCHEDULER.md` §10 |

### Simulación

- `POST /api/mock/ops`: `run` (lógica real con el Riot simulado, sin esperas), `fault` (5xx, 429 o 401), `budget` (deadline simulado), `holdLease`, `expireLease`, `freezePool`, `baselineResolve`, `baselineApprove`, `reset`.
- El estado (`/api/mock/state`) incluye `ops` (trabajos, capturas, pozo, alertas) y `baseline`.
- Panel: "Pozo de premios" (congelar), "Trabajos programados" y "Línea base". Nuevo escenario "Inicio: línea base" (`opsStart`); los escenarios reinician la operación.
- Nunca se envían correos y `/api/jobs` responde 403. En DEMO el repositorio es de solo lectura, el pozo se calcula (23 confirmados ficticios) y `/api/jobs` está bloqueado.

## 3. Archivos

**Creados**

- Worker: `workers/sologae-scheduler/{package.json, pnpm-lock.yaml, tsconfig.json, vitest.config.ts, wrangler.toml, src/index.ts, src/index.test.ts}`.
- Lógica: `src/types/Ops.ts`; `src/lib/ops/{slots, repository, service, alerts, baseline, pool, snapshotJob, ingestJob, jobs, status, testUtils}.ts`; `src/mock/server/opsStore.ts`.
- Rutas: `app/api/jobs/{ingest,snapshot,status}/route.ts`, `app/api/admin/{baseline,pool}/route.ts`.
- Migraciones: `scripts/sql/2027-01-c7-{scheduled-jobs,rank-captures,baseline-pool}.sql`.
- Scripts: `scripts/admin/{lib,run-job,job-status,baseline,pool,sanction,draw,closure}.mjs`.
- Pruebas:
  - unitarias: `src/lib/ops/{slots,repository,alerts,baseline,pool,service,snapshotJob}.test.ts`, `app/api/jobs/jobs.test.ts`, `app/api/admin/ops.test.ts`, `src/mock/server/opsFlow.test.ts`, `scripts/admin/lib.test.ts`;
  - BD: `tests/db/c7-automation.db.test.ts`;
  - E2E: `tests/e2e/req-c7-pozo-congelado.spec.ts`, `tests/e2e-mock/req-c7-operacion.spec.ts`.
- Docs: `docs/{CYCLE_7_PLAN, CYCLE_7_REPORT, CYCLE_7_VALIDACION_MANUAL, CLOUDFLARE_SCHEDULER, PROCEDIMIENTOS_ADMIN, PLANIFICACION_CICLOS}.md`.

**Modificados**

- Riot e ingesta: `src/lib/ingest/{riotClient,runIngestion}.ts`, `src/types/Ingest.ts`, `src/lib/syncStatus.ts`, `src/lib/adminAuth.ts`.
- Rutas antiguas: `app/api/{ingest-matches,snapshot}/route.ts` (lease compartido) y `app/api/challenges/route.ts` (`pool`).
- Pozo y UI: `src/types/{Challenges,Closure}.ts`, `src/utils/prizePool.ts`, `src/constants/edition.ts`, `src/hooks/usePrizeDistribution.ts`, `src/components/Challenges/index.tsx`, `app/page.tsx`.
- Cierre (solo el pozo): `src/lib/closure/{results,service}.ts`.
- Middleware y DEMO: `middleware.ts` y `src/lib/demoGuard.ts` (`/api/jobs`).
- Simulación: `src/mock/server/{store,sql,fetchInterceptor,closureStore,scenarios}.ts`, `src/mock/client/{MockPanel.tsx,runtime.ts}`, `app/api/mock/[...path]/route.ts`, `mocks/{generate,types}.ts`.
- Esquema: `app/api/setup/route.ts`, `scripts/testing-db/apply-migrations.mjs`.
- Configuración y entorno: `next.config.ts`, `scripts/dev-mock.mjs`, `scripts/build-isolated.mjs`, `.env.example`, `.gitignore` (`.wrangler/`, `.admin-logs/`), `tsconfig.json` y `vitest.config.mts` (excluyen `workers`).
- Docs: `docs/{TAREAS_PENDIENTES, SOLOGAE_CURRENT_STATUS, MIGRACIONES, CONFIGURACION_CONTACTO, CIERRE_TORNEO, MODO_SIMULACION, CONFIGURAR_EDICION, PLANIFICACION_CICLOS_7_9}.md`.

**Eliminados:** `mocks/data/payments.json`.

**Sin cambios (verificado):** `vercel.json`, `.claude/`, `app/api/admin/closure/route.ts`, `src/lib/closure/{capture,riot,repository}.ts`.

## 4. Migraciones (aplicadas solo en el proyecto Neon aislado `sologae-testing`; producción sin cambios)

| Archivo | Contenido |
|---|---|
| `2027-01-c7-scheduled-jobs.sql` | `scheduled_job_leases` (PK `job`), `scheduled_job_runs` (+ índice `job, started_at`), `scheduled_job_alerts` |
| `2027-01-c7-rank-captures.sql` | `rank_snapshot_captures` (UNIQUE `participant_id, slot`, índice `event_key, slot`) y 4 columnas aditivas en `participant_sync_status` |
| `2027-01-c7-baseline-pool.sql` | `tournament_baselines` (PK `event_key, participant_id`; CHECK de estados y de bloqueo) y `tournament_pool` (PK `event_key`) |

- Idempotentes y no destructivas. Las sentencias de `/api/setup` se **generaron desde los propios .sql** (texto idéntico), y `apply-migrations.mjs` las aplica en orden.
- `schemaConsistency.test` pasa con **15 tablas** (antes 9).
- Sin las migraciones, la aplicación funciona como antes.

## 5. Validación (frente a la línea base del ciclo 6)

| # | Comando | Ciclo 6 | Ciclo 7 |
|---|---|---|---|
| 1 | `pnpm typecheck` | OK | **OK** (0 errores) |
| 2 | `pnpm lint` | OK | **OK** (0 advertencias) |
| 3 | `pnpm lint:e2e` | OK | **OK** (0 advertencias) |
| 4 | `pnpm test` | 596/596 (93 archivos) | **716/716 (104 archivos)** |
| 5 | `pnpm exec playwright test` | 165 / 13 omitidas / 0 fallidas | **173 / 13 / 0** (8,1 min) |
| 6 | `pnpm test:e2e:mock` | 49 / 7 / 0 | **59 / 7 / 0** (7,0 min, suite completa) |
| 7 | `pnpm build:isolated` → `pnpm mock:check-bundle` | OK / OK | **OK** (`/stats` 139 kB) / **OK** (96 archivos públicos sin rastros de simulación) |
| 8 | `pnpm --dir workers/sologae-scheduler test` | — | **8/8** (typecheck del Worker OK) |
| 9 | `pnpm test:db` | PENDIENTE | **21/21 (4 archivos: ciclo 6 + `@db Ciclo 7`)** en `sologae-testing`; sin restos ficticios |

Cierre del 20-dic (validación focalizada):
- E2E del ciclo 7 y del pozo/cierre (`req-c7-pozo-congelado`, `req-c6-cierre-pozo`): **16/16**.
- Repetidos tras la corrección: typecheck, lint, lint:e2e OK; unitarias **716/716**; Worker **8/8** + `tsc` OK.
- La E2E completa (173/13/0) es del agente antes de la corrección; la corrección solo tocó una prueba `@db`.

**Defecto corregido:** `tests/db/c7-automation.db.test.ts` ("finishRun solo cierra las que están en curso")
calculaba un lease vencido con el reloj local (−1 s); el equipo local va ~1,9 s adelantado respecto de Neon, así que
el servidor lo veía vigente. Ahora usa −10 min. El código productivo no cambia: el lease usa `now()` de la base.

### Base de datos de pruebas
- Proyecto Neon **`sologae-testing`** (aws-us-east-1, rama `main`), separado del proyecto `sologae-db`.
- Destino verificado antes de escribir (`verify-target`: endpoint distinto del de producción, confirmado por el compute).
- Migraciones del ciclo 6 y 7 aplicadas (9 archivos) y re-aplicadas sin errores (idempotentes).
- `E2E_DATABASE_URL` solo en `.env.local` (ignorado por git); `DATABASE_URL` sin cambios. Solo datos ficticios.

## 6. Pruebas modificadas y justificación

| Prueba | Cambio | Motivo |
|---|---|---|
| `src/components/Challenges/PrizePoolRules.test.tsx` | `estimated` → `calculated`; la prueba de "pagos confirmados" pasa a "pozo congelado"; nueva prueba de "calculado" | Cambió la regla (RF-C7-05): ya no existen pagos confirmados |
| `src/utils/prizePool.test.ts` | El `describe` de `resolvePoolParticipants` pasa a `normalizePoolBasis` | La función se eliminó junto con la variable de entorno; se prueba la normalización de bases antiguas |
| `src/mock/demo.test.ts` | Ya no lee `payments.json` | Archivo eliminado (RF-C7-05) |
| `app/api/snapshot/route.test.ts`, `app/api/ingest-matches/route.test.ts` | El `sql` simulado devuelve la fila del lease; dos pruebas nuevas en cada una (409 con lease ocupado; liberación por `run_id`) | Las rutas antiguas ahora comparten el lease (D6/D7). Ninguna aserción existente se debilitó; "antes del inicio sin tocar la BD" se conserva (la ingesta resuelve la fase antes de tomar el lease) |
| `app/api/setup/schemaConsistency.test.ts` | 9 → 15 tablas | Seis tablas nuevas del ciclo 7 |
| `tests/e2e-mock/req-rf89-modo-simulacion.spec.ts` | "Pozo: pagos confirmados del panel" → "participantes confirmados y congelamiento" (un retiro cambia el pozo sin congelar) | El panel ya no fija pagos (RF-C7-05) |
| `src/mock/server/closureFlow.test.ts` | Antes de aprobar, congela el pozo y verifica que el cierre usa `basis: "frozen"` | `computeFinalResults` usa el pozo congelado |
| `scripts/dev-mock.test.ts`, `src/lib/adminAuth.test.ts`, `src/lib/ingest/riotClient.test.ts` | Solo agregados | Secretos inertes del ciclo 7, `getSchedulerSecret`, RF-C7-06 |
| `tests/e2e-mock/fixture.ts` | `sim.ops(...)` | Acciones de operación simulada |

Cobertura mínima pedida:
- caso normal, 401, repeticiones y ejecuciones simultáneas;
- timeouts, errores de Riot, 429 y clave expirada;
- capturas incompletas, snapshots duplicados y recuperación del lease;
- congelamiento repetido y cambios tras congelar;
- inicio y fin del torneo, cambio de fecha a las 00:00 de Chile y DST en America/Santiago (días de 50 y 46 franjas).

## 7. Decisiones tomadas

1. **Dos tablas para la concurrencia**: `scheduled_job_leases` (una fila por trabajo, lease atómico) y `scheduled_job_runs` (historial). Mantienen el `INSERT … ON CONFLICT` simple y el historial completo.
2. **Lease de 360 s**, mayor que `maxDuration` (300 s); la ejecución expirada se marca `lease_expired`.
3. **Transición tolerante (42P01)**: sin las tablas del ciclo 7, los trabajos corren sin lease ni registro, como antes, para no romper producción mientras la migración esté pendiente.
4. **Ingesta antes del inicio**: responde `skipped` sin tomar el lease (conserva "sin tocar la BD"). El snapshot hace lo mismo fuera de la fase activa.
5. **Línea base por `UPDATE`** en `participant_sync_status`: la fila la crea la ingesta, porque `last_attempt_at` es NOT NULL y no se permite `DROP NOT NULL`.
6. **Alertas**: la de la clave de Riot exige 2 ejecuciones seguidas y solo se resuelve con un éxito; recordatorio cada 6 h; sin `ALERT_EMAIL_TO` solo hay logs; en simulación nunca se envía correo.
7. **Pozo y línea base protegidos con `ADMIN_CLOSURE_SECRET`** (procedimiento administrativo del torneo); `/api/jobs/*` con `SCHEDULER_SECRET`/`SNAPSHOT_SECRET`.
8. **Pozo solo congelable desde el inicio** (409 antes). Los escenarios no lo congelan automáticamente.
9. **Cierre sin pozo congelado**: si la organización no congeló el pozo (p. ej. migración pendiente), la aprobación usa los confirmados en ese momento con `basis: "calculated"`, visible en los resultados. Se eligió no bloquear la aprobación para no cambiar el flujo del cierre del ciclo 6. La planificación anterior proponía rechazarla; queda como riesgo operativo (§8).
10. **DEMO**: pozo calculado (23 confirmados ficticios, $345.000) en lugar de los 16 "pagos" ficticios.
11. **Snapshot a las :00 y :30** (`*/30`), como se pidió. Coincide en el minuto con la ingesta; son leases distintos y juntos quedan dentro de los límites de la clave.
12. **Pruebas del Worker con `fetch` simulado** en lugar de `@cloudflare/vitest-pool-workers` (sin bindings; `workerd` es pesado y problemático en Windows). Dependencias (`typescript`, `vitest`) solo en `workers/sologae-scheduler`, con `--ignore-workspace`.
13. **Destino de los scripts**: cualquier host que no sea `localhost`, una rama de Vercel (`*-git-*`) o `SOLOGAE_PREVIEW_HOSTS` se trata como producción y se rechaza salvo `--production`.
14. **Fallas de Riot en simulación**: afectan a todas las consultas Riot simuladas mientras están activas. Los trabajos simulados corren por `/api/mock/ops` porque `/api/jobs` responde 403 en simulación.

## 8. Riesgos

- **Activación manual**: si las migraciones, los secretos y los crons no están listos el 15-ene, la ingesta queda en el cron diario de Vercel, sin capturas por franja ni línea base automática.
- **Pozo**: si no se congela, el cierre usa el valor calculado al aprobar (decisión 9). Congelarlo el 15-ene es parte del calendario de `PROCEDIMIENTOS_ADMIN.md` §9.
- **Línea base**: match-v5 puede tardar en listar una partida recién terminada, lo que daría un falso `captured`. Se mitiga con la revisión antes de la aprobación manual.
- **Clave de desarrollo de Riot**: expira cada 24 h (la alerta `riot:key_invalid` lo avisa). Con más de ~35 participantes en la fase de línea base, una ejecución no alcanza y lo pendiente se retoma en la siguiente.
- **Plan gratuito de Cloudflare**: los límites pueden cambiar y Cloudflare puede retrasar u omitir ejecuciones. Los trabajos son idempotentes y no se inventan franjas.
- **Riot real**: sigue sin ejecutarse (`test:db` ya pasó en `sologae-testing`).
- **Neon Free (cómputo)**: los crons cada 15 min mantienen el compute despierto ~10 h/día; el margen depende del tráfico web (ver §15).

## 9. Pendientes (fuera del código)

- Validación con Riot real (clave de producción): ingesta, snapshots, línea base y cierre.
- Validación manual: `docs/CYCLE_7_VALIDACION_MANUAL.md`.

## 10. Acciones manuales de la organización

1. Aplicar `2026-12-c6-*.sql` y `2027-01-c7-*.sql` en producción (respaldo y autorización); ya validadas en `sologae-testing`.
2. `SCHEDULER_SECRET` en Vercel (Preview y Production) y en Cloudflare (`wrangler secret put`).
3. `ALERT_EMAIL_TO`, `RESEND_API_KEY` y `CONTACT_FROM_EMAIL` en Vercel.
4. Desplegar el Worker (primero contra Preview), verificar y luego activar `crons = ["*/15 * * * *", "*/30 * * * *"]` contra producción **antes del 15-ene-2027 00:00**.
5. Retirar el cron diario de `vercel.json` cuando el Worker funcione (no se tocó en este ciclo).
6. 15-ene: congelar el pozo y aprobar la línea base (`docs/PROCEDIMIENTOS_ADMIN.md`).
7. Opcional: `RIOT_*` con la clave de producción.

## 11. Seguridad

- Sin secretos en código, pruebas, logs ni documentos; `.env.example` solo tiene nombres vacíos.
- Los secretos fallan cerrado: `SCHEDULER_SECRET` corto o repetido no se acepta.
- Las respuestas y los registros no incluyen PUUID, mensajes de Riot ni stack traces.
- Los scripts rechazan producción por defecto y no registran cadenas de conexión.
- `/api/jobs` y `/api/admin/{pool,baseline}` están en el rate limit administrativo y bloqueados en simulación y DEMO.

## 12. Rendimiento

- Sin dependencias nuevas en la aplicación ni gráficos nuevos.
- `/api/challenges` agrega una lectura con caché de 60 s (pozo).
- El Worker usa menos de 1 ms de CPU y 1 subrequest por ejecución.

## 13. Compatibilidad

- `rank_snapshots` y sus gráficos no cambian; `createRiotClient` sin opciones conserva su comportamiento.
- El cierre del ciclo 6 solo cambia en el pozo.
- La DEMO sigue de solo lectura.
- Las bases guardadas `confirmed`/`estimated` se normalizan a `frozen`/`calculated`.

## 14. Próximos pasos

Ciclo 9 (integración y producción) usa este ciclo como base: migraciones en producción, `test:db`,
Riot real, activación de crons y ensayo general. El ciclo 8 (streaming) y el 10 (panel administrativo)
no dependen de este ciclo más allá de los procedimientos por script. Ver `docs/PLANIFICACION_CICLOS.md`.

## 15. Estimación de consumo (18 confirmados hoy; escenarios 20 y 30)

Supuestos: 32 días, ingesta cada 15 min (96/día), snapshot cada 30 min (48/día), ~8 partidas/día por
participante, compute de Neon 0,25 CU con suspensión a los 5 min (fija en Free), clave Riot con límite
100 solicitudes/2 min. Esta tabla reemplaza las de 15 y 50 participantes de `MIGRACIONES.md` y `CLOUDFLARE_SCHEDULER.md`.

| Recurso (torneo completo) | 20 participantes | 30 participantes | Límite plan gratuito | ¿Suficiente? |
|---|---|---|---|---|
| Partidas (`match_participants`) | ~5.100 filas, ~2,5 MB | ~7.700 filas, ~3,8 MB | — | — |
| Capturas cada 30 min | 30.720 filas, ~9,8 MB | 46.080 filas, ~14,7 MB | — | — |
| Snapshots diarios + registro de ejecuciones | ~640 + 4.600 filas, < 3 MB | ~960 + 4.600 filas, < 3 MB | — | — |
| **Almacenamiento Neon total** | **~16 MB** | **~22 MB** | 0,5 GB (1 GB según la doc. vigente) | Sí (< 5 %) |
| Duración por despertar (ingesta + snapshot) | ~0,5–1 min + 5 min de suspensión | ~1–1,5 min + 5 min | — | — |
| **Cómputo Neon (solo crons)** | ~9,6 h/día → ~2,4 CU-h/día → **~41 CU-h en enero** (17 días) y ~38 en febrero | ~10,4 h/día → ~2,6 CU-h/día → **~44 CU-h en enero** y ~42 en febrero | 100 CU-h por proyecto/mes | Sí, con margen de ~55 %; el tráfico web suma (peor caso, siempre despierto: 186 CU-h/mes → No) |
| Riot: solicitudes | ~125/h; ~3.040/día; ~97.000 en total | ~190/h; ~4.560/día; ~146.000 en total | Clave dev: 100/2 min (3.000/h), expira cada 24 h | Ritmo sí (4–6 %); la clave dev no sirve 32 días → clave personal o de producción |
| Riot: ráfaga a las :00/:30 | ~42 (82 con línea base) | ~62 (122 con línea base) | 100/2 min | Sí; la línea base con 30 se reparte en 2 ejecuciones |
| Cloudflare Worker | 144 ejecuciones/día (4.608 en total), < 1 ms CPU, 1 subrequest | Igual | 100.000 solicitudes/día; 10 ms CPU; 5 Cron Triggers por cuenta (usa 2) | Sí (0,15 %) |
| Vercel: invocaciones de trabajos | ~145/día (~4.640 en total) + tráfico web | Igual | 1.000.000/mes | Sí |
| Vercel: CPU activa (espera de red no cuenta) | ~0,6 h en el torneo | ~0,8 h | 4 h/mes | Sí |
| Vercel: memoria aprovisionada (2 GB × duración) | ~75 GB-h | ~110 GB-h | 360 GB-h/mes | Sí (el tráfico web suma) |
| Vercel: duración por ejecución | ~30–60 s | ~45–90 s | `maxDuration` 300 s | Sí |

Referencia real: el proyecto `sologae-db` lleva en diciembre ~13 h activas y ~3,6 CU-h (sin crons).

**Conclusión:** con 20 o 30 participantes, los planes gratuitos de Neon, Cloudflare y Vercel alcanzan.
El tráfico web solo pone en riesgo el cómputo de Neon si mantiene el compute despierto casi todo el día.
Para eso conviene revisar el consumo semanal en la consola de Neon durante el torneo; los paneles cachean 60 s.
El bloqueante real es la **clave de Riot**: la de desarrollo expira cada 24 h.
Límites verificados en diciembre de 2026: Neon (100 CU-h/mes, scale-to-zero fijo a los 5 min) y Vercel Hobby
(4 h CPU activa, 360 GB-h, 1 M invocaciones). Las fuentes publicadas difieren en el almacenamiento de Neon
(0,5 GB o 1 GB): confirmarlo en la consola.
