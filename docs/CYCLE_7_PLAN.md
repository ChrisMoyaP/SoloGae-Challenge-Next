# Ciclo 7 — Plan: Automatización y estabilidad operativa

> 2026-12-19 · Rama `feature/speedrun` (sin commit; conserva los cambios del ciclo 6). Alcance y decisiones
> aprobados por la organización. Reordenamiento de ciclos: `docs/PLANIFICACION_CICLOS.md`.

## 1. Objetivo

Que el torneo (15-ene → 16-feb-2027) funcione sin intervención diaria: ingesta cada 15 min, snapshots
cada 30 min, línea base al inicio, pozo congelado, ejecuciones sin solaparse, límites de Riot respetados
y alertas privadas. Todo con activación manual por la organización (nada se despliega desde aquí).

## 2. Fuera de alcance

Login, autenticación de usuarios, panel administrativo, pagos, invitados, Kick/YouTube, `stream_url`,
Multistream (ciclos 8 y 10). Sin gráficos nuevos; `rank_snapshots` conserva su significado. `vercel.json`
sin cambios. La lógica del cierre del ciclo 6 sin cambios salvo el pozo (RF-C7-05). La DEMO sigue de solo lectura.

## 3. Requerimientos y diseño

| RF | Diseño |
|---|---|
| RF-C7-01 | `workers/sologae-scheduler/` (proyecto independiente: `package.json`, `tsconfig`, `wrangler.toml`, Vitest). `scheduled()` → `POST /api/jobs/{ingest|snapshot}` según `event.cron`; timeout con `AbortController`; 404 público; crons desactivados |
| RF-C7-02 | `POST /api/jobs/ingest`: `executeIngestJob` → `runScheduledJob` (lease) → `runIngestion`. `getSchedulerSecret()` (≥ 32, exclusivo, falla cerrado) |
| RF-C7-03 | `POST /api/jobs/snapshot`: `runSnapshotJob` con el cliente de Riot limitado y deadline; snapshot diario idéntico + `rank_snapshot_captures` (UNIQUE `participant_id, slot`) |
| RF-C7-04 | `tournament_baselines`: `decideBaseline` (cola 420 entre inicio y captura → `needs_review`), reintento solo de `pending`/`error`, resolución con evidencia, aprobación que bloquea |
| RF-C7-05 | `tournament_pool`; `getPublicPool` (servidor, `/api/challenges.pool`), `freezePool` (protegido, idempotente, desde el inicio), `resolveClosurePool` para el cierre |
| RF-C7-06 | `riotClient`: ventanas `RIOT_RATE_LIMITS`, 429 con `Retry-After`, 5xx/timeout con backoff, `RiotAuthError` (401/403) que aborta, `maxRequests`; `createJobRiotClient` opt-in (el cierre y las pruebas existentes no cambian) |
| RF-C7-07 | `participant_sync_status`: `last_snapshot_at`, `last_snapshot_error`, `baseline_status`, `pending_matches` (aditivas, mejor esfuerzo) |
| RF-C7-08 | `scheduled_job_leases` (lease), `scheduled_job_runs` (historial), `scheduled_job_alerts`; `GET /api/jobs/status`; alertas por Resend con umbrales, frecuencia y recuperación |
| RF-C7-09 | `scripts/admin/{lib,run-job,job-status,baseline,pool,sanction,draw,closure}.mjs` |
| RF-C7-10 | `scripts/sql/2027-01-c7-{scheduled-jobs,rank-captures,baseline-pool}.sql` + `/api/setup` + `apply-migrations.mjs` + `docs/MIGRACIONES.md` + `schemaConsistency.test` + `tests/db/c7-automation.db.test.ts` |
| RF-C7-11 | Revisión de `docs/CONFIGURACION_CONTACTO.md` (Resend compartido por contacto y alertas) y checklist en `docs/CLOUDFLARE_SCHEDULER.md` §10 |

## 4. Concurrencia (D6/D7)

Lease atómico por trabajo con un único `INSERT … ON CONFLICT (job) DO UPDATE … WHERE lease_until < now()
RETURNING`; liberación condicionada al `run_id`; expiración (360 s > `maxDuration` 300 s) para recuperarse
de ejecuciones cortadas. Las rutas antiguas (`/api/ingest-matches`, `/api/snapshot`) comparten el lease.

## 5. Simulación

Repositorio operativo en memoria (mundo simulado, reloj simulado) y acciones `POST /api/mock/ops`
(ejecutar, fallas de Riot, deadline, lease ocupado/expirado, congelar pozo, línea base). Panel: secciones
"Pozo de premios", "Trabajos programados" y "Línea base". Escenario `opsStart`. Sin red ni correo. DEMO:
repositorio de solo lectura y `/api/jobs` bloqueado.

## 6. Pruebas

Unitarias co-ubicadas (cliente de Riot, franjas y DST, repositorio, alertas, línea base, pozo, snapshot,
ejecutor con lease, rutas, scripts, Worker), flujo de simulación, E2E `tests/e2e/req-c7-*.spec.ts`,
E2E de simulación `tests/e2e-mock/req-c7-*.spec.ts`, pruebas `@db` con `describe.runIf(dbVerified())`.

## 7. Riesgos

- `test:db` y Riot real siguen pendientes (sin `E2E_DATABASE_URL` ni clave de producción).
- Activación manual: migraciones, secretos, despliegue del Worker y crons antes del 15-ene.
- Límites del plan gratuito de Cloudflare sujetos a cambios del proveedor.
