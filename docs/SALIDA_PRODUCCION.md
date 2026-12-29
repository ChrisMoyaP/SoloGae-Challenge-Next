# Guía de salida a producción — SoloGae 2 (ciclo 9)

Torneo: **viernes 15-ene-2027 21:00 al domingo 14-feb-2027 21:00 (America/Santiago)**.
Lista ordenada para publicar: `CHECKLIST_PRODUCCION.md`.
Esta guía consolida lo que falta para operar. Los procedimientos detallados siguen en sus documentos:
`MIGRACIONES.md`, `CLOUDFLARE_SCHEDULER.md`, `PROCEDIMIENTOS_ADMIN.md`, `CIERRE_TORNEO.md`,
`IMPORTACION_CSV.md`, `CONFIGURAR_EDICION.md`, `CONFIGURACION_CONTACTO.md`, `MODO_DEMO.md`,
`MODO_SIMULACION.md` y `PRUEBAS_BD_TESTING.md`.

Todo lo productivo (Vercel, Cloudflare, Neon de producción, Git) lo ejecuta **solo la organización**. Este
repositorio no despliega, no activa crons y no migra producción.

> **Estado: NO listo para producción.** Los bloqueantes reales están en §8. El código y las pruebas sí están
> listos (§9). Falta la configuración real de los servicios.

---

## 1. Estado por servicio

| Servicio | Validado en el ciclo 9 | Pendiente de configuración real |
|---|---|---|
| **Neon** | Las 10 migraciones de esquema se aplicaron de nuevo en `sologae-testing` y son idempotentes. `pnpm test:db` pasa (6 archivos, 27 pruebas, 3 nuevas). Ensayo completo del traspaso `twitch_username` → `stream_url`, de la conversión de RETIRADO y de la eliminación protegida (§4). | Respaldo y migraciones 5–10 en producción; después, los scripts de datos del ciclo 9 (§4). |
| **Riot API** | **Clave personal aprobada** (app 920493, comunidad privada; 20/1 s y 100/120 s; no expira). Variable: `RIOT_API_KEY`. Las páginas públicas ya no consultan Riot (§12). `scripts/riot/validate-riot.mjs` (solo lectura) se ejecutó con la clave actual en los **15 servidores admitidos**. Verificó Riot ID ↔ PUUID, rango/LP de SoloQ, lista y detalle de partidas, 404 de un Riot ID inexistente, cabeceras de límite y reintento ante 429. No escribe en ninguna base. La ingesta y los snapshots se prueban con Riot simulado en `test:db` y en las pruebas unitarias. | Confirmar que `RIOT_API_KEY` (local y Vercel) es la clave de la app 920493 y no la de desarrollo: ambas tienen el mismo límite, la API no las distingue. Para una publicación abierta al público hará falta la clave de producción (pendiente, no bloquea la comunidad privada). |
| **Twitch** | Credenciales actuales: token de aplicación (200), detección de directos y espectadores por lote (`helix/streams`, límite de 800 puntos/min) y revocación del token. En la E2E se verificaron embed, audio (`setMuted`/`setVolume`), cambio de principal, Multistream y fin de transmisión, con reproductores simulados. **Mínimo oficial 400×300** aplicado (§6). | Embed real en el dominio publicado: `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS` debe incluir el dominio de producción. Validarlo con un canal real tras el despliegue (§7.1). |
| **Kick** | Adaptador oficial (`api.kick.com/public/v1`, OAuth client_credentials) cubierto con pruebas unitarias y E2E simuladas. | **Sin credenciales** (`KICK_CLIENT_ID`/`KICK_CLIENT_SECRET` no existen). Validación real pendiente (§5.1). Sin ellas, los canales de Kick figuran "sin configurar" y el resto funciona. |
| **YouTube** | Adaptador oficial (Data API v3, sin `search.list`) con interruptor de cuota. **Nuevo:** el TTL de la caché crece con la cantidad de canales (§6). | **Sin `YOUTUBE_API_KEY`.** Validación real pendiente (§5.2). |
| **Cloudflare Worker `sologae-scheduler`** | 8 pruebas del Worker y su typecheck pasan. `wrangler.toml` está revisado: crons `*/15` (ingesta) y `*/30` (snapshot) quedan desactivados (`crons = []`), timeout de 290 s y el secreto fuera del archivo. | Secreto, URL de destino, despliegue y activación (§7.2). |
| **Vercel** | `build:isolated` y `mock:check-bundle` pasan. Inventario de variables en §3. | Variables nuevas (§3), despliegue y retiro del cron diario (§7.3). |
| **Resend (alertas y contacto)** | Código existente sin cambios: envía alertas cuando un trabajo falla y no aplica límite cuando no hay configuración. | `RESEND_API_KEY`, `CONTACT_FROM_EMAIL` (dominio verificado) y `ALERT_EMAIL_TO`. |
| **DEMO / simulación** | La simulación (`dev:mock`) tiene SQL en memoria y `fetch` interceptado, con reinstalación tras cada recompilación (corrección del ciclo 8). DEMO usa datos ficticios, Twitch real solo para el canal aprobado y un `DATABASE_URL` inválido a propósito (`*.invalid`). En DEMO las rutas de administración y de procesos y toda escritura responden 403 (`demoGuard`). Los scripts de administración exigen la rama de pruebas verificada o `--production` con `ADMIN_DATABASE_URL` explícita. Ninguno de los dos modos puede llegar a Neon de producción. | — |

## 2. Credenciales que faltan

| Credencial | Para qué | Quién la obtiene |
|---|---|---|
| `RIOT_API_KEY` | Clave **personal aprobada** (app 920493) para la comunidad privada: cargarla en `.env.local` (revisión local) y en Vercel (Production y Preview) | Organización. Para una publicación **abierta al público**: *Production API Key* (pendiente; no bloquea el torneo de la comunidad privada). |
| `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET` | Detectar directos de Kick | §5.1 (solo si algún participante transmite en Kick) |
| `YOUTUBE_API_KEY` | Detectar directos de YouTube | §5.2 (solo si algún participante transmite en YouTube) |
| `SCHEDULER_SECRET` | Worker → Vercel | Generarlo (`openssl rand -base64 48`); el mismo valor en Vercel y Cloudflare |
| `RESEND_API_KEY`, `CONTACT_FROM_EMAIL`, `ALERT_EMAIL_TO` | Alertas por correo | Resend → dominio verificado → API key de envío |
| `ADMIN_DATABASE_URL` (solo local, por sesión) | Scripts de administración contra producción (`--production`) | Neon de producción, rol con permisos de escritura; nunca en `.env.local` ni en Vercel |

## 3. Variables de entorno (inventario real del código)

Las columnas Prod y Prev corresponden a los ambientes Production y Preview de Vercel. Leyenda: **R** = obligatoria, O = opcional, — = no se usa.
El estado indica qué existe hoy en `.env.local` (solo nombres; los valores no se leen ni se copian).

| Variable | Servicio | Prod | Prev | Estado / nota |
|---|---|---|---|---|
| `DATABASE_URL` | Neon | R | R (rama aislada) | Existe. En Preview debe apuntar a una rama aislada, nunca a producción. |
| `RIOT_API_KEY` | Riot | R | R | Existe; **es de desarrollo**. |
| `RIOT_RATE_LIMITS`, `RIOT_MAX_REQUESTS_PER_RUN`, `RIOT_MIN_INTERVAL_MS`, `RIOT_MAX_RETRIES`, `RIOT_SERVER_RETRIES`, `RIOT_REQUEST_TIMEOUT_MS`, `RIOT_VERIFY_CONCURRENCY` | Riot (ajuste) | O | O | No definirlas: por defecto 15/1 s y 80/120 s por región (margen bajo 20/100 de la clave personal). |
| `INGEST_MAX_NEW_MATCHES` | Ingesta (tope por participante) | — | — | Solo la revisión local (`scripts/review-local.mjs`, 20). **No** definir en Vercel. |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` | Twitch | R | R | Existen y son válidas (validadas). |
| `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS` | Twitch embed | R | R | Debe incluir el dominio público (y el de Preview, si se prueba ahí). |
| `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET` | Kick | O | O | **Faltan.** |
| `YOUTUBE_API_KEY` | YouTube | O | O | **Falta.** |
| `NEXT_PUBLIC_EVENT_NAME`, `NEXT_PUBLIC_EVENT_START`, `NEXT_PUBLIC_EVENT_END` | Edición | R | R | Existen. Comprobar las fechas del torneo: `2027-01-15T21:00:00-03:00` y `2027-02-14T21:00:00-03:00` (`CONFIGURAR_EDICION.md`). |
| `SNAPSHOT_SECRET` | Procesos manuales (`/api/setup`, `/api/snapshot`) | R | R | Existe. |
| `CRON_SECRET` | Cron diario de Vercel | R mientras exista el cron | — | Se vuelve **obsoleta** al retirar el cron (§7.3). |
| `SCHEDULER_SECRET` | Worker de Cloudflare | R | R | **Falta.** Al menos 32 caracteres, distinto de los demás secretos. |
| `ADMIN_IMPORT_SECRET` | Importación CSV | R (solo durante la importación) | O | Falta; definirla solo para importar. |
| `ADMIN_CLOSURE_SECRET` | Cierre del torneo | R (desde el 14-feb) | O | Falta. |
| `RESEND_API_KEY`, `CONTACT_FROM_EMAIL`, `ALERT_EMAIL_TO` | Resend / alertas | R (alertas) | O | **Faltan.** |
| `CONTACT_ENABLED`, `CONTACT_TO_EMAIL`, `NEXT_PUBLIC_CONTACT_URL`, `NEXT_PUBLIC_CONTACT_LABEL` | Contacto | O | O | Formulario deshabilitado si faltan (`CONFIGURACION_CONTACTO.md`). |
| `E2E_DATABASE_URL` | Pruebas (`sologae-testing`) | — | — | Solo local. Nunca en Vercel. |
| `ADMIN_DATABASE_URL`, `DRAW_DATABASE_URL` | Scripts locales | — | — | Solo en la sesión local de la organización, al usar `--production`. |
| `DEMO_MODE`, `SOLOGAE_MOCK`, `NEXT_PUBLIC_SOLOGAE_MOCK`, `SOLOGAE_DEMO_DIST`, `MOCK_PORT`, `DEMO_PORT` | DEMO / simulación | — (DEMO: solo en su despliegue) | — | **Nunca** en el proyecto de producción. |

**Obsoletas:**
- `CRON_SECRET`, cuando se retire el cron de Vercel.
- `twitch_username`, que no es una variable sino la columna eliminada en §4.

No se encontraron otras variables sin uso.

## 4. Base de datos: secuencia de producción, respaldo y recuperación

### 4.1 Respaldo (obligatorio antes de cualquier paso)
1. En la consola de Neon (proyecto de producción): **Branches → Create branch** desde `main`, con el nombre
   `backup-pre-c9-AAAAMMDD`. Es instantánea y sirve como punto de restauración completo.
2. Opcional, una copia fuera de Neon: `pg_dump "<cadena de producción>" -Fc -f sologae-pre-c9.dump` (desde
   un equipo de la organización, con la cadena en una variable de la sesión, nunca en archivos del repositorio).
3. Anotar la hora exacta del respaldo. Neon también permite restaurar a un instante (*point-in-time restore*)
   dentro de la ventana de historial del plan.

### 4.2 Estructura (migraciones de esquema, en este orden)
Cada archivo es idempotente y no destructivo. Se aplican con el editor SQL de Neon (un archivo por vez) o
llamando una sola vez a `GET /api/setup` con `SNAPSHOT_SECRET`, que es equivalente para las tablas y columnas.

| Paso | Archivo (`scripts/sql/`) | Antes de |
|---|---|---|
| 1 | `2026-12-rf75-participant-sync.sql` | Activar el Worker |
| 2 | `2026-12-c6-tournament-closure.sql` | 14-feb-2027 |
| 3 | `2027-01-c7-scheduled-jobs.sql` | Activar el Worker |
| 4 | `2027-01-c7-rank-captures.sql` | Activar el Worker |
| 5 | `2027-01-c7-baseline-pool.sql` | 15-ene-2027 21:00 |
| 6 | `2027-02-c8-stream-url.sql` | Importar participantes |
| 7 | `2027-02-c9-participant-live.sql` | Desplegar el ciclo 9 / activar el Worker (sin ella el sitio muestra el último rango diario y nadie "en partida") |
| 8 | `2027-02-c9-riot-budget.sql` | Activar el Worker (sin ella el límite de Riot es por proceso, no compartido) |
| 9 | `2027-02-c9-match-end-context.sql` | Desplegar el código que la usa (sin la columna, la ingesta de partidas falla) |

Las migraciones 1 a 4 de `MIGRACIONES.md` (baseline, región, estado, índices) ya están en producción. Repetirlas no cambia nada.
Comprobación: `SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1;` debe
listar `participant_sync_status`, `tournament_closures`, `scheduled_job_*`, `rank_snapshot_captures`,
`tournament_baselines`, `tournament_pool`, `participant_live_status`, `riot_request_budget` y, en `participants`, la columna `stream_url`; en `match_participants`, la columna `end_context`.

### 4.3 Datos (separados de la estructura; `scripts/sql/data/`)
1. **Desplegar primero la versión del ciclo 9.** Ya no escribe `twitch_username` y lee el usuario de Twitch desde `stream_url`.
   También funciona con la columna presente.
2. `2027-01-c9-01-stream-url-backfill.sql`. Ejecutarlo dentro de `BEGIN; … COMMIT;` en el editor SQL. Hace:
   - crea el respaldo `participants_c9_backup` (id, alias, `twitch_username`, `stream_url`, estado);
   - convierte `RETIRADO` en `competition_status = 'withdrawn'`, sin tocar a los descalificados ni `prize_eligible`, y limpia el marcador;
   - copia los usuarios válidos de Twitch (usuario, `@usuario` o enlace) a `https://www.twitch.tv/<usuario>`, sin sobrescribir ningún `stream_url`.

   Su última consulta debe devolver **0 filas**. Las filas que devuelva son valores no válidos que se revisan a mano.
3. Verificar el sitio: Ranking (columna de stream y RETIRADOS), Inicio, Multistream y perfiles.
4. Solo entonces ejecutar `2027-02-c9-02-drop-twitch-username.sql`. Se niega a eliminar la columna si falta el respaldo,
   si queda algún RETIRADO o si hay usuarios sin `stream_url`. Es idempotente.
5. `participants_c9_backup` se conserva hasta el cierre del torneo. Después la organización puede eliminarla.

Los dos scripts se ensayaron en `sologae-testing`, en un esquema temporal, con `tests/db/c9-stream-backfill.db.test.ts`.
El ensayo cubrió usuario, enlace, `@`, RETIRADO activo, RETIRADO descalificado, valor no válido, enlace de Kick existente,
sin canal, idempotencia, rechazo con datos pendientes, eliminación y consultas de la aplicación sin la columna.

### 4.4 Recuperación
| Problema | Acción |
|---|---|
| Error al aplicar una migración de esquema | Son idempotentes: corregir la causa y repetir. Si la base quedó inconsistente, **restaurar** desde la rama `backup-pre-c9-*` (Neon → *Restore*). |
| El backfill dejó datos incorrectos (antes del DROP) | `UPDATE participants p SET stream_url = b.stream_url, twitch_username = b.twitch_username, competition_status = b.competition_status, status_updated_at = b.status_updated_at FROM participants_c9_backup b WHERE p.id = b.id;` |
| La columna ya se eliminó y hace falta | `ALTER TABLE participants ADD COLUMN twitch_username TEXT;` y luego `UPDATE … FROM participants_c9_backup` (como en la fila anterior). La aplicación funciona con o sin la columna. |
| Pérdida grave de datos | Restaurar con *point-in-time restore* a la hora anotada en §4.1, o con `pg_restore` del volcado. |

## 5. Credenciales de Kick y YouTube (paso a paso)

### 5.1 Kick (solo si algún participante transmite en Kick)
1. Iniciar sesión en kick.com con la cuenta de la organización → **Settings → Developer → Create App**.
2. Nombre `SoloGae`. URL de redirección: el dominio público (no se usa porque la app solo usa client_credentials,
   pero el formulario la exige). Scopes: **ninguno adicional** (solo se leen datos públicos de canales).
3. Copiar el **Client ID** y el **Client Secret** a Vercel (Production y Preview) como `KICK_CLIENT_ID` y
   `KICK_CLIENT_SECRET`. Volver a desplegar.
4. Validar (§7.1): `GET /api/twitch/live` debe responder con `platforms.kick = "ok"`.

### 5.2 YouTube (solo si algún participante transmite en YouTube)
1. En console.cloud.google.com, usar el proyecto de Google de la organización (puede ser el mismo de otros
   servicios) o crear `sologae`.
2. **APIs & Services → Library → YouTube Data API v3 → Enable**.
3. **Credentials → Create credentials → API key**. En *API restrictions* dejar solo **YouTube Data API v3**.
   En *Application restrictions* poner **None**, porque las IP de Vercel no son fijas. La clave solo se usa en el servidor.
4. Guardarla en Vercel como `YOUTUBE_API_KEY`. Volver a desplegar.
5. Cuota: 10.000 unidades/día por proyecto. No se usa OAuth ni se piden permisos de usuario.

No hace falta ninguna otra credencial: Twitch reutiliza `TWITCH_CLIENT_ID` y `TWITCH_CLIENT_SECRET`.

## 6. Cambios del ciclo 9 en streaming
- **Mínimo de Twitch 400×300.**
  - **Escritorio.** Cada reproductor mide al menos **534 px de ancho**, porque 300 px de alto en 16:9 exigen 534 de ancho. El video no se deforma.
    Si no caben, el escenario crece hacia abajo. Con un ancho de 1.440 px:
    - cuadrícula de 2 columnas;
    - modo lateral: principal de unos 850 px y secundarios de 534;
    - franja inferior: 2 por fila.
  - **Móvil.** Una sola columna a todo el ancho en los tres modos. Una pantalla de teléfono mide menos de 400 px,
    así que el mínimo no se puede cumplir; esta es la opción más cercana. Es una limitación del dispositivo y queda documentada.
  - Se mantienen el máximo de **9** y los **4 iniciales**.
- **Cuota de YouTube.** La caché de directos va de 120 s a `ceil((canales + 1) × 86.400 / 4.000)` s.
  Con 10 canales son unos 4 min y con 30, unos 11 min. El consumo no pasa de unas 4.000 unidades/día por instancia,
  con margen para 2 instancias y para `channels.list`. El interruptor de cuota del ciclo 8 (pausa de 1 h) se mantiene.
- **Twitch y Kick.** Una consulta por lote cada 60 s (Twitch: hasta 100 canales; Kick: hasta 50). Con 30 participantes son
  1.440 consultas/día por plataforma, muy por debajo de sus límites.

## 7. Comandos manuales (organización)

### 7.1 Validación real de streaming (después de desplegar)
1. Abrir `https://<dominio>/api/twitch/live`. Para cada plataforma, `platforms` debe estar en `"ok"` (o en `"unconfigured"` si no se usa).
2. Con un canal real de cada plataforma en directo, comprobar en `/multistream`:
   - que aparece en Directos con su cantidad de espectadores;
   - que el embed se reproduce;
   - el audio (activar y silenciar);
   - el cambio de principal;
   - que con 4 o más reproductores ninguno mide menos de 534×300 en escritorio;
   - que el reproductor se retira cuando la transmisión termina.
3. La validación de Riot puede repetirse en cualquier momento sin escribir datos:
   `node --env-file=.env.local scripts/riot/validate-riot.mjs LA2,LA1,NA1`. La salida indica el tipo de clave.

### 7.2 Worker de Cloudflare (desde `workers/sologae-scheduler/`)
```bash
# 1. Ensayo contra Preview (ambiente aislado)
openssl rand -base64 48                       # generar SCHEDULER_SECRET (no guardarlo en archivos)
# Vercel → Settings → Environment Variables: SCHEDULER_SECRET (Preview y Production) → Redeploy
pnpm dlx wrangler secret put SCHEDULER_SECRET  # pegar el mismo valor
# wrangler.toml: TARGET_BASE_URL = "https://<preview>.vercel.app"  (Preview con DATABASE_URL de rama aislada)
pnpm dlx wrangler deploy --dry-run            # revisa sin publicar
pnpm dlx wrangler dev --test-scheduled        # local: curl "http://localhost:8787/__scheduled?cron=*/15+*+*+*+*"
pnpm dlx wrangler deploy                      # publica (aún sin crons)
# 2. Verificar GET https://<preview>/api/jobs/status → ejecuciones "success"
# 3. Producción (antes del 15-ene-2027 21:00): ver §13.3 (modo adaptativo, un cron "*/2 * * * *").
#    wrangler.toml: TARGET_BASE_URL = "https://<dominio de producción>"
pnpm dlx wrangler deploy
pnpm dlx wrangler tail                        # observar las primeras ejecuciones
```
El control de concurrencia (lease atómico, 6 min), el registro de ejecuciones, la recuperación de los pendientes
en la siguiente ejecución y las alertas por Resend ya están implementados (`CLOUDFLARE_SCHEDULER.md`).
Necesitan las migraciones 1, 3 y 4 de §4.2.

### 7.3 Retiro del cron de Vercel (solo con el Worker confirmado en producción)
1. Con al menos 24 h de ejecuciones `success` del Worker en `/api/jobs/status`, eliminar el bloque `crons` de
   `vercel.json` (la organización hace el commit) y desplegar.
2. Vercel → Settings → Cron Jobs: confirmar que no queda ninguno.
3. Eliminar `CRON_SECRET` de Vercel.

Mientras convivan ambos crons no hay conflicto, porque comparten el lease.

### 7.4 Al terminar
El 14-feb, después del cierre (`CIERRE_TORNEO.md`): `crons = []` en `wrangler.toml` y `pnpm dlx wrangler deploy`.

## 8. Bloqueantes reales para iniciar el torneo
1. **Clave de Riot.** La personal (app 920493) está aprobada para la comunidad privada: falta cargarla en Vercel y
   confirmar que no es la de desarrollo. Una publicación abierta al público requiere la clave de producción.
2. **Migraciones en producción** (§4.2). Sin las 3, 4 y 5 no hay lease, capturas, línea base ni pozo congelado; sin la 7 no hay rango actualizado tras cada partida; sin la 8 el presupuesto de Riot no se comparte entre procesos.
3. **Worker activado** (§7.2) con `SCHEDULER_SECRET`. Sin él, solo corre el cron diario de Vercel (una ingesta al día).
4. **Despliegue de la versión de los ciclos 6 a 9 en Vercel.** `origin/desarrollo` está en `9454f23`, sin los ciclos 6 a 8.
   La organización debe integrar `feature/speedrun` y desplegar.
5. **Importación de los participantes reales** (CSV) antes del 15-ene 21:00; la **línea base** se captura al inicio y se aprueba después.

No bloquean el inicio:
- Kick y YouTube. Sin credenciales, esos canales figuran "sin configurar".
- Resend. Sin configuración las alertas solo quedan en el registro; es recomendable configurarlo.
- La eliminación de `twitch_username`. La aplicación funciona con la columna presente.

## 9. Resultados de la validación del ciclo 9
Regresión única, ejecutada después de todos los cambios. Los resultados por comando están en el informe del ciclo
(`docs/TAREAS_PENDIENTES.md`, ciclo 9).

## 10. Checklist operativo

### Antes del inicio (hasta el 14-ene-2027)
- [ ] Respaldo de Neon (§4.1) → migraciones de estructura (§4.2).
- [ ] Desplegar en Vercel la versión integrada, con las variables de §3 y fechas y cuota de inscripción revisadas (`CONFIGURAR_EDICION.md`).
- [ ] Scripts de datos del ciclo 9 (§4.3).
- [ ] Importar el CSV: primero en modo de vista previa, luego con verificación de Riot (`IMPORTACION_CSV.md`). Validar cuentas (PUUID) y enlaces de stream.
- [ ] Validación real de streaming (§7.1).
- [ ] Worker: ensayo en Preview → producción con crons (§7.2).
- [ ] El 15-ene desde las 21:00: congelar el pozo y capturar la línea base (`node scripts/admin/pool.mjs`, `baseline.mjs` con `--production`; `PROCEDIMIENTOS_ADMIN.md` §9). Revisar y aprobar la línea base.
- [ ] Confirmar que el sitio muestra "En curso" el 15-ene a las 21:00.

### Durante el torneo
- [ ] A diario: `/api/jobs/status` y `node scripts/admin/job-status.mjs --production` (sin `failed` repetidos ni alertas abiertas).
- [ ] Si hay fallas: `node scripts/admin/run-job.mjs ingest|snapshot --production` para recuperar; los pendientes se retoman solos.
- [ ] Sanciones y retiros manuales: `sanction.mjs` (advertencia, suspensión, pérdida de premio, descalificación) y retiros con `competition_status = 'withdrawn'` (`PROCEDIMIENTOS_ADMIN.md`).
- [ ] Una vez por semana: consumo en Neon (CU-h), Vercel (CPU activa) y cuota de YouTube.
- [ ] Consumo de Riot por ejecución en `/api/jobs/status` (`summary.riot.byHost`): debe quedar bajo 80 cada 2 min por región.

### Al final (14-feb-2027)
- [ ] Capturar el ranking final y revisar los casos pendientes (partidas sin procesar, sanciones abiertas).
- [ ] Cierre y aprobación de premios con `closure.mjs` y `ADMIN_CLOSURE_SECRET` (`CIERRE_TORNEO.md`).
- [ ] Verificar los resultados congelados en `/premios` y `/ranking` (sin cambios tras el cierre).
- [ ] Desactivar los crons (§7.4) y quitar `ADMIN_IMPORT_SECRET`.

Fuera de alcance: login, panel administrativo, pagos y automatización de Discord. El check-in y check-out de la verificación
de identidad (reglamento §9) son manuales.

## 11. Consumo estimado (32 días)
Se mantiene la tabla del ciclo 7 (`CYCLE_7_REPORT.md` §15) para Neon, Riot, Cloudflare y Vercel. Lo que cambia con el streaming multiplataforma:

| Recurso | 20 participantes | 30 participantes | Límite gratuito | Mitigación |
|---|---|---|---|---|
| Twitch Helix | ≤ 1.440 lotes/día | ≤ 1.440 lotes/día | 800 puntos/min | Lote único, caché de 60 s |
| Kick API | ≤ 1.440 lotes/día | ≤ 1.440 lotes/día | Sin límite público documentado; uso mínimo | Lote de 50, caché de 60 s |
| YouTube (si todos usaran YouTube) | TTL de 454 s (~8 min) → ≤ 4.000 u/día por instancia | TTL de 670 s (~11 min) → ≤ 4.000 u/día por instancia | 10.000 u/día | TTL dinámico + pausa de 1 h al agotarse. Escenario realista (≤ 5 canales): TTL de 120–130 s, ≤ 4.000 u/día |
| Vercel: `/api/twitch/live` | ≤ 1.440 invocaciones/día por región (CDN de 60 s) | Igual | 1 M/mes | Sin cambios |
| Neon: lectura de participantes del directo | 1 consulta/min mientras haya visitantes | Igual | 100 CU-h/mes | Es el riesgo conocido del ciclo 7: con visitantes todo el día, el compute no se suspende (~186 CU-h). Revisar cada semana; si supera ~70 CU-h a mitad de mes, pasar a un plan pagado por un mes o subir la caché de los paneles |
| Resend | Solo alertas (≤ 10/día) | Igual | 100 correos/día, 3.000/mes | Alertas con reenvío limitado |

## 12. Riot: fuentes de datos, presupuesto y frecuencia (ciclo 9)

### 12.1 Qué consultaba Riot por cada visita (corregido)
Rango/LP en Ranking, Inicio, Perfil (`/api/riot`), Predicción (`/api/prediction`) y estadísticas
(`/api/tournament-stats`), más "en partida" (`/api/riot/active-game`, `/api/riot/live-games` y Ranking) consultaban
Riot cuando vencía la caché de cada instancia: con 30 participantes, hasta unas 30 solicitudes cada 30–45 s por
instancia, compitiendo con la ingesta por el mismo límite. Ahora todas leen `participant_live_status` en Neon
(`src/lib/liveStatus.ts`, caché de 20 s): **ninguna visita genera solicitudes a Riot**. Partidas, historial,
desafíos, premios, gráficos y calendario ya venían de Neon y no cambiaron.
Riot queda reservado para: registro e importación, ingesta, rango/LP, snapshots, línea base, cierre y procedimientos
administrativos.

### 12.2 Control de solicitudes
- Límite interno **15/1 s y 80/120 s por región** (host de Riot), bajo el de la clave (20/100).
- **Reserva atómica, compartida entre procesos e instancias** (tabla `riot_request_budget`, migración
  `2027-02-c9-riot-budget.sql`, `src/lib/ingest/riotBudget.ts`):
  - cada solicitud se reserva en Neon **antes** de enviarse, en una transacción con `pg_advisory_xact_lock` por región;
  - solo se suma si la ventana de 1 s y la de 120 s lo permiten;
  - dos procesos simultáneos se serializan en el bloqueo y no pueden tomar el mismo cupo (prueba `@db`: 30 reservas concurrentes con cupo 10 conceden exactamente 10);
  - el reloj es el de la base;
  - una ejecución interrumpida deja como mucho 1 reserva sin usar, que vence sola a los 120 s: nunca cuenta de menos ni bloquea más allá de la ventana.
  - Si la tabla no existe o la base falla en un entorno real, **no se consulta Riot**: el trabajo se pospone y el error queda en la ejecución (`errors` de `/api/jobs/status`) y en el log `[riot-budget]`. No hay limitador local como alternativa. Solo la simulación mantiene el limitador en memoria.
- Si no hay cupo, espera 1 s y reintenta; sin tiempo, el trabajo se **pospone** (estado `incomplete`) y lo pendiente
  sigue en la próxima ejecución. Además, ingesta y snapshot se ejecutan en secuencia (Worker) y con lease.
- Se respetan `Retry-After` y la recuperación ante 429 y 5xx. Se reutiliza el PUUID.
- Las partidas ya guardadas no se vuelven a pedir. Una partida que compartieron varios participantes se descarga una sola vez por ejecución.
- El listado es incremental: desde la última partida guardada menos 1 h, en vez de todo el torneo en cada ejecución.

### 12.3 Detección rápida
En cada ejecución, spectator-v5 (1 solicitud por participante) indica quién está en partida:
- si un participante salió de su partida, o pasó a otra, se lista y se descarga de inmediato;
- durante los 10 min siguientes se vuelve a listar hasta que Riot publique el detalle;
- después se actualizan su rango y su LP;
- quien sigue en la misma partida no se lista;
- hay un barrido de seguridad de cada participante cada 15 min.

El snapshot de 30 min reutiliza el rango guardado si tiene menos de 6 h (el LP solo cambia al jugar) y consulta Riot
para la línea base. La captura reutilizada conserva en `captured_at` la **fecha real en que se obtuvo el dato** (no la
hora del snapshot); `slot` indica la franja. Así un dato antiguo nunca aparece como consulta nueva.

**Latencia esperada:** 2 a 4 min desde el fin de la partida, según cuándo Riot publique el detalle.

### 12.4 Mediciones con 3 cuentas reales (revisión local, 20-dic-2026)
| Ejecución | Solicitudes | Duración |
|---|---|---|
| Primera ingesta (41 partidas: 20 + 1 + 20) | 49 (americas 43, la2 6), sin 429 | 24,8 s |
| Ingesta sin novedades | 3 (spectator) | 3,3 s |
| Ingesta tras terminar una partida (Diego y Meeex, la misma partida real) | 8: spectator 3, listados 2, detalle 1 (compartido), rango 2 | 6,0 s; detectada y guardada en la primera ejecución posterior al fin (< 2 min), con el LP actualizado |
| Repeticiones posteriores | 3 por ejecución; ninguna partida se vuelve a descargar | ~3,3 s |

### 12.5 Consumo estimado (32 días)
Supuestos, a partir de lo medido con las cuentas reales:
- spectator: 1 solicitud por participante y ejecución;
- cada partida terminada: ~1,5 listados, 1 detalle (compartido si juegan juntos) y 1 de rango;
- barrido de seguridad cada 15 min;
- snapshot: 0 solicitudes con el rango reutilizado, 2 por participante el día de la línea base;
- 8 partidas por participante al día;
- ventana rápida de 16:00 a 02:00 (cada 2 min, 300 ejecuciones) y cada 15 min el resto (56 ejecuciones);
- 48 snapshots al día.

| Recurso | 20 participantes | 30 participantes | Límite (plan actual) | ¿Alcanza? |
|---|---|---|---|---|
| Riot: spectator por día | 7.120 | 10.680 | — | — |
| Riot: listados y barridos por día | ~2.150 | ~3.230 | — | — |
| Riot: detalle de partidas por día | ~160 | ~240 | — | — |
| Riot: rango por día | ~160 | ~240 | — | — |
| **Riot total por día** | **~9.600** | **~14.400** | ~72.000/día por región (100/120 s) | Sí (13 % y 20 %) |
| Riot: pico por ejecución sin novedades | 20 en una región | 30 en una región | 80/120 s interno, 100 de la clave | Sí |
| Riot: pico por ejecución con 5 partidas terminadas | ~40 | ~50 | 80/120 s | Sí; si no alcanza, se pospone sin pérdida |
| Riot: línea base (1 vez) | ~40 | ~60 | 80/120 s | Sí (se reparte en 2 ejecuciones si hace falta) |
| Duración por ejecución sin novedades | ~20 s | ~30 s | 300 s (Vercel) | Sí |
| Duración por ejecución con 5 partidas | ~30 s | ~40 s | 300 s | Sí |
| Cloudflare Worker (cron cada 2 min) | 720 disparos/día, 22.300 al mes | Igual | 100.000/día | Sí |
| Vercel: invocaciones de trabajos | ~404/día, ~12.900 en total | Igual | 1 M/mes | Sí |
| Vercel: CPU activa de los trabajos (casi todo es espera de red) | ~0,7 h/mes | ~1 h/mes | 4 h/mes | Sí; el tráfico web se suma |
| Vercel: memoria-tiempo de los trabajos | ~25 GB-h/mes | ~35 GB-h/mes | 360 GB-h/mes | Sí |
| Vercel: visitas (ninguna llama a Riot) | Según tráfico | Según tráfico | 1 M invocaciones/mes | Sí para una comunidad privada |
| Neon: tiempo despierto (adaptativo) | ~14,9 h/día | Igual | — | — |
| Neon: cómputo (adaptativo) | ~3,7 CU-h/día: **~63 CU-h en enero** (17 días) y **~56 en febrero** | Igual | 100 CU-h/mes | Sí (~35 % de margen para visitas fuera de la ventana) |
| Neon: cómputo con ingesta cada 2 min las 24 h | 6 CU-h/día: **~102 en enero** | Igual | 100 CU-h/mes | **No** |
| Neon: almacenamiento (partidas, capturas, registros, presupuesto) | ~16 MB | ~22 MB | 0,5 GB | Sí |
| Neon: escrituras extra del ciclo 9 | ~10.000 filas/día de reservas (se borran a los 15 min) y 20 filas de estado | ~14.500 y 30 | — | Sí (tabla de pocas filas) |

### 12.6 Frecuencia definitiva (modo adaptativo; en preproducción desde diciembre, §13)
Cada 2 min las 24 h **no es sostenible** en el plan gratuito de Neon. Neon solo se suspende tras 5 min sin consultas;
cualquier frecuencia menor a 5 min lo mantiene despierto y, en enero, superaría las 100 CU-h.

La alternativa más rápida viable es el **modo adaptativo del Worker**:
- un cron `*/2 * * * *`;
- ingesta cada 2 min entre las 16:00 y las 02:00 de Chile (`FAST_WINDOW = "16-02"`);
- fuera de esa ventana, cada 15 min (`IDLE_EVERY_MIN = "15"`; disparos a los :00, :16, :30 y :46), para que Neon se
  suspenda alrededor del 65 % de ese tiempo. Corregido en el ciclo 9: con disparos pares, `minuto % 15 === 0` solo
  ocurría a los :00 y :30 (la ingesta de reposo habría sido cada 30 min);
- snapshots a los :00 y :30, antes de la ingesta.

`workers/sologae-scheduler/wrangler.toml` ya trae esta configuración (apuntando a preproducción). Revisar las CU-h
la primera semana. Si suben más de lo estimado, acortar la ventana (p. ej. `"18-01"`).

### 12.7 Revisión local con datos reales
`node scripts/review-local.mjs verify|migrate|seed|start|ingest|snapshot|auto` (`auto` reproduce el Worker: ingesta cada 2 min y snapshot a los :00 y :30):
- usa la rama Neon `revision-real` de `sologae-testing`, separada de la rama de las pruebas automatizadas, en `.env.revision.local` (ignorado por git);
- registra las 3 cuentas de prueba;
- el período es local: 7 días antes del primer `start` hasta el 14-ene-2027;
- trae como máximo 20 partidas por cuenta;
- muestra el aviso "PRUEBA LOCAL CON DATOS REALES";
- corre en http://127.0.0.1:3121.

La simulación (`dev:mock`) y la DEMO no cambian de propósito.

### 12.8 Monitoreo (sin panel nuevo)
| Qué | Dónde |
|---|---|
| Última ingesta y último snapshot correctos, fallidos, pendientes o colgados, solicitudes a Riot, 429, esperas de presupuesto, duración, origen (Cloudflare u otro), duplicados, rango y partidas por participante, CU-h y almacenamiento de Neon | `node scripts/review-local.mjs status [horas]` (solo lectura sobre revision-real) |
| Lease, capturas, línea base, pozo y alertas | `GET /api/jobs/status` con `Authorization: Bearer <SCHEDULER_SECRET>` y, en preproducción, `x-vercel-protection-bypass` |
| Vercel (invocaciones, CPU activa, GB-h) | Panel de Vercel → *Usage* (cuenta completa: preproducción y DEMO suman) |
| Cloudflare (disparos, errores, duración) | `pnpm dlx wrangler tail sologae-scheduler` en vivo, o panel → Workers → sologae-scheduler → *Metrics* |
| Cuota de YouTube | Google Cloud → APIs → YouTube Data API v3 → *Quotas* (10.000 unidades/día por proyecto de Google) |

## 13. Preproducción autónoma (diciembre 2026) y paso al torneo oficial

### 13.1 Arquitectura
`desarrollo` → Vercel **sologae-preprod** (rama de producción del proyecto; protegido con Vercel Authentication →
*All Deployments*) → Neon **sologae-testing / revision-real** (rol `sologae_app` de lectura y escritura, sin
administración). El Worker **sologae-scheduler** (modo adaptativo) llama a `/api/jobs/*` con el Bearer
`SCHEDULER_SECRET` y la cabecera `x-vercel-protection-bypass` (`VERCEL_BYPASS_SECRET`): el bypass solo atraviesa la
protección de Vercel y las rutas siguen exigiendo su propio Bearer. Período de prueba: 13-dic-2026 → 14-ene-2027;
al terminar, los trabajos quedan en `skipped` solos. `main` (producción) y `sologae-demo` no cambian.

### 13.1.1 Estado (20-dic-2026)
- **URL:** https://sologae-preprod.vercel.app (Vercel Authentication, *All Deployments*; sin sesión, todas las
  páginas y APIs redirigen al inicio de sesión de Vercel). Commit desplegado: `1d8fd69` (desarrollo, PR #18).
- Variables (solo Production): `DATABASE_URL` (rol `sologae_app`), `RIOT_API_KEY`, `SCHEDULER_SECRET`,
  `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` (secretas) y `NEXT_PUBLIC_EVENT_START/END/NAME`,
  `NEXT_PUBLIC_SOLOGAE_REVIEW`. Cron Jobs de Vercel desactivados; solo se compila `desarrollo`.
- Rol `sologae_app` en revision-real: SELECT/INSERT/UPDATE/DELETE; sin DDL, sin `neon_superuser`.
- Worker: versión `66416717`, cron `*/2 * * * *`, secretos `SCHEDULER_SECRET` y `VERCEL_BYPASS_SECRET`. Cloudflare
  tardó ~8 min en activar el cron nuevo (primer disparo efectivo 17:00).
- Latencia real con Cloudflare: partida de Diego terminada 17:25:58, guardada 17:26:50 (0,9 min) con el LP actualizado en el mismo ciclo y visible en la web a las 17:27:07 (~1,2 min tras el fin).
- Secretos de operación local en `.env.revision.local` (`PREPROD_SCHEDULER_SECRET`, `PREPROD_BYPASS_SECRET`).

### 13.2 Transición desde la ingesta local
1. Configurar Vercel y comprobar la protección **antes** de cargar credenciales.
2. Detener `node scripts/review-local.mjs auto` (y el sitio local `start`, si ya no se usa).
3. Desplegar el Worker con el cron. Desde ese momento solo Cloudflare consulta Riot con la clave personal.
4. Confirmar con `status 1` que las ejecuciones nuevas tienen origen Cloudflare y "otras" = 0.

### 13.3 Torneo oficial (antes del 15-ene-2027 21:00)
1. Respaldo y migraciones 5–12 en producción (§4.1–4.2): la organización aplica los SQL en la consola de Neon del
   proyecto oficial, verificando el endpoint. Los scripts de `scripts/testing-db/` nunca se usan contra producción.
2. Vercel de producción (rama `main`): variables de §3 con las fechas oficiales, `RIOT_API_KEY`, `SCHEDULER_SECRET`
   nuevo, rol de lectura y escritura propio, sin `DEMO_MODE`. Deshabilitar sus Cron Jobs de Vercel (el Worker los
   reemplaza) y verificar que el sitio muestre la fecha de inicio oficial.
3. Importar el CSV definitivo (`IMPORTACION_CSV.md`), y, el 15-ene desde las 21:00, congelar el pozo y capturar y aprobar la línea base
   (§10).
4. **Apagar la automatización de preproducción**: quitar `RIOT_API_KEY` de sologae-preprod (una sola clave = un solo
   consumidor) y, en el Worker, cambiar `TARGET_BASE_URL` al dominio oficial, actualizar los secretos
   (`wrangler secret put SCHEDULER_SECRET`; `VERCEL_BYPASS_SECRET` solo si producción está protegida) y
   `pnpm dlx wrangler deploy`.
5. Primeras horas: `wrangler tail` y `/api/jobs/status` de producción. Recuperación: §4.4 y
   `scripts/admin/run-job.mjs`. Cierre: `CIERRE_TORNEO.md` y §10 "Al final".
