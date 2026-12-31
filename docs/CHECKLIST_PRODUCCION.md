# Checklist `desarrollo` → producción (`main`)

Torneo: **viernes 15-ene-2027 21:00 → domingo 14-feb-2027 21:00** (hora de Chile). Los pasos van en orden.
El detalle de cada uno está en `SALIDA_PRODUCCION.md` (§) y los documentos enlazados. Todo lo ejecuta la organización.

## Ventana de consultas (30-dic-2026)
Riot, Neon y Cloudflare solo trabajan entre el **15-ene 20:00** y el **14-feb 22:30**:
- **Worker:** `crons`, `ACTIVE_FROM` y `ACTIVE_UNTIL` en `workers/sologae-scheduler/wrangler.toml`. Apunta a producción; preproducción ya no se actualiza sola.
- **Sitio:** `src/constants/queryWindow.ts` (1 h antes del inicio, 90 min después del fin). Antes, las API públicas responden 503 sin tocar la base; contacto y administración funcionan.
- De 20:00 a 21:00 solo se preparan rangos y "en partida"; no se guardan partidas.
- Tras las 22:30, una partida que empezó antes de las 21:00 y siga en curso se recupera a mano: `node scripts/admin/run-job.mjs ingest --production`.
- **Premios:** muestra «Por confirmar» hasta importar participantes; cada importación actualiza el pozo sola. Si se retira o edita a alguien directo en la base antes del inicio, hay que volver a desplegar.
- Desafíos y pozo se actualizan cada ~10 min (`s-maxage=600`) para cuidar los 5 GB de lectura mensual de Neon.
- Se eliminó el cron diario de Vercel (`vercel.json`).

## A. Antes de tocar producción
- [ ] El PR de `feature/speedrun` está fusionado en `desarrollo` y https://sologae-preprod.vercel.app compila y carga.
- [ ] `pnpm validate` termina sin errores sobre lo que se va a publicar.
- [ ] Reglamento revisado en la web y en el PDF: fechas, hora de término y cuota de $15.000.
- [ ] Participantes avisados de las nuevas fechas y horas.

## B. Base de datos de producción (Neon)
- [ ] Confirmar que se está en el proyecto de **producción** (comparar el host con el de `DATABASE_URL` en Vercel).
- [x] Respaldo: rama `backup-pre-sologae2-20261230` (30-dic-2026).
- [x] Estructura aplicada y comparada con preproducción: 257 objetos, 0 diferencias.
- [ ] Decidir qué hacer con los datos de la edición anterior. Si se borran: `help/procedures/reset-sologae2.md`.
      **Es destructivo**, y su `TRUNCATE` debe revisarse antes (`MIGRACIONES.md`, «Hallazgo pendiente»).

## C. Variables en Vercel (proyecto de producción, ambiente *Production*)
Sin las tres primeras, **el build falla**. Las `NEXT_PUBLIC_*` solo se aplican con un build nuevo.
- [ ] `NEXT_PUBLIC_EVENT_NAME` = `SoloGae 2`
- [ ] `NEXT_PUBLIC_EVENT_START` = `2027-01-15T21:00:00-03:00`
- [ ] `NEXT_PUBLIC_EVENT_END` = `2027-02-14T21:00:00-03:00`
- [ ] `DATABASE_URL` apunta a producción.
- [ ] `RIOT_API_KEY` es la clave personal aprobada, no la de desarrollo (vence a las 24 h).
- [ ] `SNAPSHOT_SECRET`, `SCHEDULER_SECRET` y `ADMIN_CLOSURE_SECRET` (≥ 32 caracteres, distintos entre sí). `CRON_SECRET` mientras exista el cron de Vercel.
- [ ] `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` y
      `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS` = `www.sologae-challenge.cl,sologae-challenge.cl`
- [ ] `ADMIN_IMPORT_SECRET` (≥ 32 caracteres, distinto de los demás), solo mientras se importa el CSV.
- [ ] Contacto: `CONTACT_ENABLED`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL`, `RESEND_API_KEY` (y `ALERT_EMAIL_TO`). Kick: `KICK_CLIENT_ID` y `KICK_CLIENT_SECRET`.
- [ ] Opcionales: Resend para alertas, Kick y YouTube (§3).
- [ ] **No existen** `DEMO_MODE`, `SOLOGAE_MOCK`, `NEXT_PUBLIC_SOLOGAE_MOCK` ni `NEXT_PUBLIC_SOLOGAE_REVIEW`.
- [ ] Si un despliegue falla: Vercel → Deployments → el fallido → Build Logs, y leer el primer error.

## D. Publicar en `main`
- [x] El revert del PR #28 quedó absorbido con una fusión en `feature/speedrun`: ya no hay que revertirlo a mano.
- [ ] Abrir el PR con **base `main`** y **compare `desarrollo`**. No debe mostrar conflictos. Fusionar.
- [ ] Vercel → el despliegue de `main` queda en *Ready*.

## E. Comprobar https://www.sologae-challenge.cl/ (computador y teléfono)
- [ ] Inicio muestra la bienvenida: contador, «Viernes 15 de enero de 2027, 21:00 h» y «Domingo 14 de febrero de 2027, 21:00 h».
- [ ] La barra superior no aparece, y toda página salvo `/reglamento` y `/premios` muestra la bienvenida (`/admin` sigue abierta para importar).
- [ ] `sologae-challenge.cl` (sin `www`) redirige y el candado HTTPS es válido.
- [ ] Reglamento y Premios abren desde los botones. (Ranking, Desafíos, Multistream y perfiles se revisan antes en preproducción.)
- [ ] El PDF del reglamento descarga la versión con las fechas nuevas.
- [ ] No aparecen el distintivo de demo, el panel de simulación ni el aviso de prueba.
- [ ] `/api/twitch/live` responde `platforms.twitch = "ok"`. El directo real en Multistream se comprueba al abrir el torneo.

## F. Participantes y automatización (antes del 15-ene)
- [ ] Importar el CSV definitivo con vista previa (`IMPORTACION_CSV.md`): 0 errores y Riot ID correctos.
- [ ] Quitar `RIOT_API_KEY` de preproducción: una sola clave no debe tener dos consumidores.
- [ ] `SCHEDULER_SECRET` de Vercel (Production) igual al del Worker.
- [ ] 15-ene 20:00: `/api/jobs/status` muestra ejecuciones del Worker. Antes de esa hora es normal que no haya ninguna.
- [ ] No cambiar más las fechas: identifican la línea base, el pozo y el cierre en la base de datos.

## G. Viernes 15-ene
- [ ] Pedir que nadie tenga una SoloQ en curso a las 21:00: esa cuenta quedaría en revisión manual (`needs_review`).
- [ ] 21:00 — la bienvenida desaparece sola y vuelve la barra superior.
- [ ] 21:00–21:30 — `job-status`: ejecuciones `success` y línea base capturada.
- [ ] Congelar el pozo con `pool.mjs freeze`. Antes de las 21:00 lo rechaza.
- [ ] Resolver los casos `needs_review` y aprobar la línea base (`PROCEDIMIENTOS_ADMIN.md` §9).
- [ ] La primera partida terminada aparece en el sitio en unos 5 minutos.

## H. Si algo sale mal
- **Sitio:** Vercel → Deployments → último despliegue bueno → *Instant Rollback*. No revierte la base de datos.
- **Datos:** restaurar desde la rama de respaldo (§4.4).
- **Worker:** `crons = []` en `wrangler.toml` y `pnpm dlx wrangler deploy`.
