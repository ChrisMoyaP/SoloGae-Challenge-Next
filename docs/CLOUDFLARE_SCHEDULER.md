# Planificador en Cloudflare Workers — `sologae-scheduler` (RF-C7-01)

> Ciclo 7 · 2026-12-19. El código vive en `workers/sologae-scheduler/`. **Este repositorio nunca despliega
> ni configura servicios reales**: todas las acciones sobre Cloudflare y Vercel de esta guía las ejecuta la
> organización, en el orden de la §10.

## 1. Propósito y arquitectura

- Vercel Hobby solo permite crons diarios (`vercel.json`: `GET /api/ingest-matches` a las `0 9 * * *` UTC).
  El torneo necesita ingesta cada 15 min y snapshots cada 30 min.
- El Worker existente `sologae-scheduler` (plan gratuito) dispara esas tareas con **Cron Triggers** y
  hace **una sola llamada HTTP** por ejecución a un endpoint protegido de Vercel:

```
Cron Trigger (Cloudflare) ──► Worker sologae-scheduler ──POST + Bearer──► Vercel /api/jobs/{ingest|snapshot}
                                                                             │  lease atómico (Neon)
                                                                             ├─► Riot API (cliente limitado)
                                                                             └─► Neon (escrituras idempotentes)
```

- El Worker **no** accede a Neon ni a Riot, no guarda estado y no tiene bindings. Toda la lógica, el
  lease, los límites de Riot, el registro de ejecuciones y las alertas están en Vercel.
- `fetch()` público responde **404**: el Worker no expone nada por HTTP.

## 2. Tareas, crons y endpoints

| Tarea | Cron (UTC) | Endpoint | Qué hace |
|---|---|---|---|
| Ingesta | `*/15 * * * *` | `POST /api/jobs/ingest` | `runIngestion` incremental (mismo proceso que el cron diario), con lease `ingest` |
| Snapshot | `*/30 * * * *` | `POST /api/jobs/snapshot` | Snapshot diario (`rank_snapshots`, mismo comportamiento), captura por franja de 30 min (`rank_snapshot_captures`) y línea base hasta su aprobación; lease `snapshot` |

- El snapshot corre a las :00 y :30. Coincide en el minuto con la ingesta de esas horas: son trabajos
  distintos (leases distintos) y juntos quedan dentro de los límites de la clave de Riot (§9). La franja de
  30 min se calcula en el servidor (piso a :00/:30) con la hora real de lectura, así que un retraso de
  Cloudflare de unos segundos no cambia la franja. La primera ejecución del torneo (15-ene 21:00, hora de
  Chile) captura la línea base con su hora real (nunca se presenta como la hora exacta de inicio).
- La tarea se elige por `event.cron`, comparándolo con las variables `INGEST_CRON` y `SNAPSHOT_CRON`.
  Un cron desconocido se registra como error y no llama a nada.
- Si el endpoint responde **409** (otra ejecución tiene el lease, p. ej. el cron diario de Vercel o una
  ejecución manual), el Worker lo registra como `busy` (resultado esperado, no error).
- Fuera del periodo del torneo los endpoints responden `skipped` sin consultar Riot ni la base.

## 3. Configuración (`wrangler.toml`)

| Clave | Tipo | Valor |
|---|---|---|
| `name` | — | `sologae-scheduler` (el Worker existente) |
| `TARGET_BASE_URL` | variable | URL base de Vercel (Preview para pruebas; producción al activar). En el repositorio queda `https://REEMPLAZAR.vercel.app` |
| `INGEST_CRON` / `SNAPSHOT_CRON` | variable | Deben coincidir exactamente con `[triggers] crons` |
| `REQUEST_TIMEOUT_MS` | variable | `290000` (Vercel corta la función a los 300 s) |
| `SCHEDULER_SECRET` | **secreto** | Solo con `pnpm dlx wrangler secret put SCHEDULER_SECRET`. Nunca en `wrangler.toml` |
| `[triggers] crons` | — | **Vacío (`[]`) en el repositorio**: crons desactivados hasta que la organización los active |

`SCHEDULER_SECRET`: ≥ 32 caracteres, aleatorio, **distinto** de `SNAPSHOT_SECRET`, `CRON_SECRET`,
`ADMIN_IMPORT_SECRET` y `ADMIN_CLOSURE_SECRET` (si se repite, Vercel lo rechaza y falla cerrado). El mismo
valor va en Vercel (Settings → Environment Variables) y en el Worker.

## 4. Pruebas

- `pnpm --dir workers/sologae-scheduler test`: pruebas unitarias del handler con `fetch` simulado
  (entorno Node): selección por cron, Bearer y cabecera de origen, 409/skipped/incomplete, errores HTTP,
  timeout con `AbortController`, error de red, configuración inválida, logs sin el secreto y `fetch()` 404.
- **Elección documentada:** no se usó `@cloudflare/vitest-pool-workers`. El Worker no usa bindings, el
  pool agrega `workerd`/Miniflare (dependencia pesada con problemas conocidos en Windows, el entorno de
  desarrollo) y las pruebas no deben abrir red. El handler es TypeScript estándar (`fetch`,
  `AbortController`), por lo que el entorno Node lo ejecuta igual.
- Dependencias **solo** en `workers/sologae-scheduler/` (`typescript`, `vitest`, instaladas con
  `pnpm install --ignore-workspace`). La raíz excluye `workers/` de `tsconfig`, Vitest y ESLint.
- Prueba local opcional (organización): `pnpm --dir workers/sologae-scheduler dev` (`wrangler dev
  --test-scheduled`) y luego `curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"` apuntando
  `TARGET_BASE_URL` a `http://localhost:3000` con `pnpm dev` en otra terminal.

## 5. Límites del plan gratuito de Cloudflare

Valores según la documentación pública de Cloudflare Workers (plan Free) a diciembre de 2026;
**verificarlos en el panel antes de activar**, porque Cloudflare puede cambiarlos.

| Límite | Plan gratuito | Uso de SoloGae |
|---|---|---|
| Cron Triggers por cuenta | 5 | 2 |
| Solicitudes por día | 100.000 | 144 ejecuciones programadas/día (96 + 48), 1 subrequest cada una |
| CPU por invocación | 10 ms | < 1 ms: la espera de red (`fetch` a Vercel) no cuenta como CPU |
| Subrequests por invocación | 50 | 1 |
| Duración de `scheduled` (tiempo real) | Hasta 15 min para Cron Triggers | ≤ 290 s (timeout propio), normalmente segundos |
| Frecuencia mínima de cron | 1 min | 15 y 30 min |

- Cloudflare puede retrasar o, ante incidentes, omitir una ejecución: la ingesta y el snapshot son
  idempotentes y la siguiente ejecución continúa. Las franjas omitidas **no se inventan**.
- Las ejecuciones simultáneas (p. ej. reintento de Cloudflare + cron de Vercel) las resuelve el lease.

## 6. Comportamiento en Vercel (endpoints)

- Autorización: `Authorization: Bearer <SCHEDULER_SECRET>` o `<SNAPSHOT_SECRET>` (uso manual). No
  aceptan `CRON_SECRET` ni `ADMIN_CLOSURE_SECRET`. Sin secretos configurados responden 401.
- `maxDuration = 300` s; el presupuesto para Riot termina 30 s antes. Lo que no alcanza queda pendiente
  (`status: "incomplete"`, `errorCode: "deadline"`) y se retoma en la siguiente ejecución.
- Respuestas: 200 (`success` o `incomplete`), 409 (`busy`), 500 (`failed`, con código: `riot_key_invalid`,
  `db_error`, `unexpected`), 503 (la base no permite coordinar el lease), 401.
- Middleware: `/api/jobs/*` está en la lista de rutas administrativas (rate limit 5 req/min por IP) y
  responde 403 en simulación y DEMO.

## 7. Concurrencia (lease)

- Tabla `scheduled_job_leases`, una fila por trabajo. Se adquiere con un único
  `INSERT … ON CONFLICT (job) DO UPDATE … WHERE lease_until < now() RETURNING` (atómico; el driver HTTP
  de Neon no mantiene sesión, por lo que no se usan advisory locks).
- Duración 360 s (mayor que `maxDuration`): una ejecución viva nunca lo pierde; una interrumpida lo
  pierde al expirar y la siguiente lo recupera, marcando la anterior como `lease_expired`.
- Se libera solo con el `run_id` dueño. Las rutas antiguas (`/api/ingest-matches` del cron de Vercel y
  `/api/snapshot`) comparten el mismo lease.
- Sin las tablas del ciclo 7 (migración pendiente, error 42P01) los trabajos corren **sin lease**, como
  antes del ciclo 7, y `/api/jobs/status` informa `migrated: false`.

## 8. Observabilidad y alertas

- Cloudflare: logs del Worker (una línea JSON por ejecución: tarea, resultado, estado HTTP, duración; sin
  secretos). Activar *Workers Logs* en el panel si se quieren conservar.
- Vercel: `GET /api/jobs/status` (Bearer `SNAPSHOT_SECRET` o `SCHEDULER_SECRET`) o
  `node scripts/admin/job-status.mjs --target <url>`: última ejecución, fallos consecutivos, lease,
  capturas, línea base, pozo y alertas.
- Alertas por correo (Resend a `ALERT_EMAIL_TO`): 3 fallos consecutivos, 4 ejecuciones seguidas sin
  completar, clave de Riot inválida en 2 ejecuciones seguidas (incluye errores de base de datos en el
  detalle); recordatorio cada 6 h como máximo, un correo consolidado y aviso de recuperación. Un error
  aislado nunca genera correo. Sin Resend configurado: solo logs.

## 9. Estimación de solicitudes a Riot

Supuestos: N participantes, ~8 partidas/día por participante activo, PUUID ya guardado.

| Tarea | Por ejecución | Por hora | Por día |
|---|---|---|---|
| Ingesta (cada 15 min) | N listados + detalles nuevos | 4N + ~N/3 | 96N + ~8N |
| Snapshot (cada 30 min) | N (league-v4) | 2N | 48N |
| Línea base (solo hasta aprobarla) | +1 a 3 por participante pendiente | — | una vez |

| N | Por hora (aprox.) | Por día (aprox.) | Ráfaga máxima por ejecución |
|---|---|---|---|
| 15 | 95 | 2.280 | 60 (snapshot con línea base) |
| 20 | 125 | 3.040 | 80 |
| 30 | 190 | 4.560 | 120 |
| 50 | 315 | 7.600 | 200 |

- **Clave de desarrollo** (20 solicitudes/1 s y 100/2 min): valores por defecto
  `RIOT_MIN_INTERVAL_MS=1300` y `RIOT_RATE_LIMITS=20:1,100:120`. Una ejecución de 80 solicitudes tarda
  ~104 s. Con 50 participantes en la fase de línea base (200 solicitudes) la ventana de 2 min obliga a
  esperar y puede no alcanzar en una ejecución: lo pendiente se retoma en la siguiente (≤ 30 min).
  La clave de desarrollo expira cada 24 h: la alerta `riot:key_invalid` lo avisa.
- **Clave de producción** (p. ej. 500/10 s y 30.000/10 min): `RIOT_MIN_INTERVAL_MS=25` y
  `RIOT_RATE_LIMITS=500:10,30000:600`. Configurar según los límites que asigne Riot a la aplicación.

## 10. Activación (acciones manuales de la organización)

> Ciclo 9: los comandos exactos (secreto, ensayo en Preview, `--dry-run`, despliegue, crons y retiro del cron de Vercel) están en `docs/SALIDA_PRODUCCION.md` §7.2–7.4.

1. Aplicar las migraciones del ciclo 7 en una rama Neon aislada y validar (`pnpm db:migrate:testing`,
   `pnpm test:db`); luego, con respaldo y autorización, en producción (`docs/MIGRACIONES.md`).
2. Generar `SCHEDULER_SECRET` y configurarlo en Vercel (Preview y Production) y redeploy.
3. En el Worker: `pnpm dlx wrangler secret put SCHEDULER_SECRET`, ajustar `TARGET_BASE_URL` a una URL
   **Preview** y desplegar (`pnpm dlx wrangler deploy`). Probar con `wrangler dev --test-scheduled` o
   activando temporalmente los crons contra Preview.
4. Verificar `GET /api/jobs/status` (ejecuciones `success`, sin alertas) y los logs del Worker.
5. Cambiar `TARGET_BASE_URL` a producción, activar `[triggers] crons = ["*/15 * * * *", "*/30 * * * *"]`
   y desplegar **antes del 15-ene-2027 21:00** (hora de Chile).
6. Configurar alertas: `ALERT_EMAIL_TO`, `RESEND_API_KEY`, `CONTACT_FROM_EMAIL` (`docs/CONFIGURACION_CONTACTO.md`).
7. Retirar el cron diario de Vercel (`vercel.json`) cuando el Worker funcione en producción. Mientras
   ambos existan no hay conflicto: comparten el lease. (`vercel.json` no se modificó en este ciclo.)
8. Al terminar el torneo, los endpoints responden `skipped`; desactivar los crons (`crons = []`) y desplegar.

## 10.1 Ciclo 9: modo adaptativo y protección de Vercel
- `wrangler.toml` usa el modo adaptativo (un cron `*/2 * * * *`, ver `SALIDA_PRODUCCION.md` §12.6 y §13).
- Si el sitio está protegido por Vercel Authentication, el Worker envía `x-vercel-protection-bypass` con el secreto
  `VERCEL_BYPASS_SECRET` (`wrangler secret put VERCEL_BYPASS_SECRET`). Solo atraviesa la protección de Vercel: las rutas
  siguen exigiendo `Authorization: Bearer <SCHEDULER_SECRET>`. Un 401 sin JSON se registra como "bloqueado por la
  protección de Vercel".

## 11. Problemas frecuentes

| Síntoma | Causa probable | Acción |
|---|---|---|
| Worker registra `no autorizado` (401) | `SCHEDULER_SECRET` distinto en Vercel y Cloudflare, corto o repetido | Regenerar y configurar el mismo valor en ambos; redeploy de Vercel |
| `busy` frecuente | Ejecuciones de más de 15 min o lease de una ejecución cortada | Revisar duración en `/api/jobs/status`; el lease expira solo en 6 min |
| `incomplete` con `deadline` seguidos | Demasiadas solicitudes para la clave (dev) | Normal en la fase de línea base o con muchos participantes; con clave de producción ajustar `RIOT_*` |
| `failed` `riot_key_invalid` | Clave de Riot expirada (la de desarrollo dura 24 h) | Renovar `RIOT_API_KEY` en Vercel y redeploy |
| `migrated: false` en el estado | Migraciones del ciclo 7 sin aplicar | Aplicarlas (§10.1) |
| `cron sin tarea asociada` en los logs | `INGEST_CRON`/`SNAPSHOT_CRON` no coinciden con `[triggers]` | Igualar las expresiones y desplegar |
| No llegan correos de alerta | Falta `ALERT_EMAIL_TO`, `RESEND_API_KEY` o `CONTACT_FROM_EMAIL` válidos | Revisar los logs de Vercel (`[alertas] … solo registro`) |
