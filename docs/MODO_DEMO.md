# Modo DEMO (RF-101)

Versión de demostración de SoloGae 2 para mostrar a los organizadores. Usa la misma aplicación
(rutas, componentes y cálculos reales) con los datos ficticios de `mocks/data` y el emulador SQL
del modo simulación, en un **build de producción** desplegable en Vercel.

Se activa **solo** con la variable de servidor `DEMO_MODE=true` (valor exacto). No se puede activar
por URL, cabeceras ni cookies.

## Qué muestra

- Torneo ficticio en curso: siempre el **día 20 de 32**, a la hora actual de Chile. Es igual en todas
  las instancias de Vercel y en todos los navegadores (no depende de memoria compartida).
- **Flyypy Peladito** (`Flyypy#6969`, LAS, canal `flyypy`) en lugar del participante ficticio
  *Racha Dorada*. Conserva sus partidas, snapshots y estadísticas, que son ficticias.
- Indicador discreto **"DEMO · Datos de prueba"**. No hay panel de simulación.
- Inicio, Ranking, Desafíos, perfiles, gráficos, Comunidad y páginas legales.
- **Streams:** reproductor oficial de Twitch, solo para `flyypy`. Se inicia silenciado, con
  reproducción automática si el navegador lo permite, en formato 16:9. El audio se activa desde el
  control del reproductor. `parent` = el dominio desde el que se abre el sitio (más
  `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS`, si se define).

| Situación | Se muestra |
|---|---|
| Twitch configurado, flyypy transmitiendo | Reproductor, "● EN DIRECTO", espectadores y tiempo en directo |
| Twitch configurado, flyypy sin transmitir | Televisión durmiendo ("No hay participantes en directo") |
| Sin credenciales de Twitch o Helix con error | Reproductor de flyypy con "Canal de Twitch · estado no verificado" (no afirma que está en directo) |

No se muestran streams ficticios ni se consulta ningún otro canal.

## Seguridad (con `DEMO_MODE=true`)

- **Base de datos:** el emulador en memoria reemplaza a Neon y nunca se crea un cliente de Neon.
  Si los datos ficticios no cargan, las rutas responden 500. Nunca se usa otra fuente.
- **Riot:** se responde con datos ficticios dentro del proceso; nunca sale a la red.
- **Red del servidor:** cualquier otro host se bloquea. Twitch solo se permite para el token y para
  `helix/streams` / `helix/users` de `flyypy`.
- **Middleware, solo lectura:**
  - `/api/setup`, `/api/snapshot`, `/api/ingest-matches` (incluido el cron), `/api/match-debug` y
    `/api/admin/*` responden **403**;
  - cualquier `POST`/`PUT`/`PATCH`/`DELETE` responde **403**;
  - `/admin/*` (importador CSV) responde **404**;
  - la API del simulador (`/api/mock/*`) responde **404**.
  - Por lo tanto no hay sanciones, cambios de participantes, sorteos ni escrituras. Además, el
    emulador SQL rechaza las escrituras.
- **Datos ficticios:** los JSON viajan solo dentro de las funciones del servidor; no están en
  `public/` ni son descargables. En los builds **sin** DEMO se excluyen del artefacto del servidor.
- **No indexación:** `<meta name="robots" content="noindex, nofollow">` y la cabecera
  `X-Robots-Tag: noindex, nofollow` en todo el sitio.
- **Sin `DEMO_MODE`:** la aplicación funciona exactamente igual que antes.

## 1. Ejecutar la DEMO localmente

No modifica archivos `.env*`. Neon y Riot reciben valores inertes. Si `.env.local` tiene
credenciales de Twitch, se usan solo para el estado de `flyypy`.

```bash
pnpm demo:build      # build de producción con DEMO_MODE=true en .next-demo/
pnpm demo:start      # http://localhost:3102  (Ctrl+C para detener)
```

Pruebas automáticas (headless, sin internet en el navegador): `pnpm demo:build` y luego
`pnpm test:e2e:demo`.

## 2. Variables de entorno en Vercel

**Recomendado:** un **proyecto de Vercel aparte** (p. ej. `sologae-demo`) conectado al mismo
repositorio y a la rama con estos cambios. Así el proyecto de producción conserva sus variables y
sus fechas oficiales sin tocarse.

En *Settings → Environment Variables* del proyecto DEMO (entorno *Production*, que aplica al build
y a la ejecución):

| Variable | Valor | Obligatoria |
|---|---|---|
| `DEMO_MODE` | `true` | Sí |
| `TWITCH_CLIENT_ID` | credencial de la app de Twitch | No (sin ella: "estado no verificado") |
| `TWITCH_CLIENT_SECRET` | credencial de la app de Twitch | No |
| `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS` | p. ej. `www.sologae-challenge.cl` | No (el dominio actual ya se incluye) |

**No definir** en el proyecto DEMO: `DATABASE_URL`, `E2E_DATABASE_URL`, `RIOT_API_KEY`,
`SNAPSHOT_SECRET`, `CRON_SECRET`, `ADMIN_IMPORT_SECRET` ni variables `PG*`/`NEON_*`/`POSTGRES_*`.
No son necesarias y así no existe ninguna credencial que pudiera filtrarse.

`NEXT_PUBLIC_EVENT_*` tampoco hace falta: el build DEMO usa el periodo del torneo ficticio.

El cron de `vercel.json` también existirá en el proyecto DEMO, pero responde 403. Se puede
desactivar en *Settings → Cron Jobs*.

## 3. Desplegar la DEMO

1. Subir la rama con estos cambios (commit y push los haces tú; este flujo no los realiza).
2. En Vercel: *Add New → Project*, importar el repositorio y elegir la rama. Framework: Next.js; los
   comandos por defecto de pnpm sirven.
3. Definir las variables del punto 2 **antes** del primer despliegue y desplegar (o *Redeploy*).
4. Si *Deployment Protection* está activa, los organizadores tendrán que iniciar sesión en Vercel.
   Desactívala para ese proyecto si la demo debe ser pública con el enlace.

## 4. Comprobar el stream de Flyypy

1. Abrir la URL de la DEMO (`https://<proyecto>.vercel.app`): Inicio debe mostrar el indicador
   "DEMO · Datos de prueba" y la sección de streams con Flyypy Peladito.
2. `https://<proyecto>.vercel.app/api/twitch/live` debe responder:
   - `"status":"ok"` con `flyypy` → está en directo;
   - `"status":"ok"` con lista vacía → no transmite (televisión durmiendo);
   - `"status":"unverified"` → faltan credenciales de Twitch o Helix falló.
3. El reproductor debe cargar (sin el error de Twitch *"refused to connect"*). Su URL incluye
   `parent=<dominio>`. Para **www.sologae-challenge.cl**, basta con asignar ese dominio al proyecto
   DEMO, porque el dominio actual se agrega automáticamente. Twitch exige HTTPS, que Vercel ya
   entrega.
4. Activar el audio desde el control de volumen del reproductor.

## 5. Desactivar el modo DEMO

- **Proyecto aparte:** pausar o eliminar el proyecto DEMO en Vercel, o quitarle el dominio. El
  proyecto de producción no se ve afectado.
- **Mismo proyecto (no recomendado):** eliminar `DEMO_MODE`, restaurar las variables reales y hacer
  *Redeploy* **sin la caché de build**. `DEMO_MODE` cambia el build: fechas del evento, inclusión de
  archivos y `noindex`.

## 6. Regresar al funcionamiento normal

Sin `DEMO_MODE`, el código se comporta igual que antes de RF-101:

- Neon real, Riot, Twitch para todos los participantes y procesos administrativos protegidos por
  sus claves;
- sin indicador DEMO ni `noindex`;
- datos ficticios excluidos del artefacto del servidor.

En local: `pnpm dev` (normal) o `pnpm dev:mock` (simulación con panel).
