# Planificación de ciclos (6 a 10)

> 2026-12-19 · Reemplaza a `PLANIFICACION_CICLOS_7_9.md` (que se conserva solo como redirección).
> Reordenamiento aprobado por la organización: la automatización pasa al **ciclo 7** (crítica antes del
> 15-ene-2027), el streaming multiplataforma y Multistream al **ciclo 8**, la integración y salida a
> producción al **ciclo 9** y el panel administrativo al **ciclo 10**. Seguimiento de estados:
> `docs/TAREAS_PENDIENTES.md`.

## 1. Estructura de ciclos y dependencias

| Ciclo | Objetivo | Depende de | Estado / condición de entrada |
|---|---|---|---|
| **6** | Reglamento, premios y cierre del torneo | — | Implementado y validado (pendiente `test:db` y Riot real) |
| **7** | Automatización y estabilidad operativa | 6 | **Implementado** (ver `docs/CYCLE_7_REPORT.md`); activación manual por la organización |
| **8** | Streaming multiplataforma y Multistream | 6 | No iniciado; requiere credenciales oficiales de Kick y YouTube |
| **9** | Integración y salida a producción | 6, 7 (y 8 si llega a tiempo) | Clave de producción de Riot; respaldo y autorización de migraciones |
| **10** | Panel administrativo | 6, 7 | No iniciado; reemplaza los procedimientos por scripts del ciclo 7 |

- **Fechas críticas:** inicio el 15-ene-2027 00:00 (hora de Chile). Antes de esa fecha deben estar
  aplicadas las migraciones del ciclo 7 y activados los Cron Triggers del Worker (acción de la organización).
- Si el ciclo 8 no llega a tiempo, el ciclo 9 sale con Twitch (lo que funciona hoy) y el ciclo 8 se publica después.
- Los ciclos 8 y 10 no dependen entre sí.

## 2. Decisiones que cambian el alcance (vigentes)

1. **Sin invitados gratuitos ni gestión de pagos.** Todo participante registrado tiene la inscripción
   confirmada y aporta $15.000 al pozo. La organización cobra fuera del sitio. Reemplaza D9 del ciclo 6.
2. **Pozo = participantes confirmados × inscripción**, con confirmado = `competition_status <> 'withdrawn'`
   (sin el marcador `RETIRADO`; no depende de `active`), **congelado al inicio** (implementado en el ciclo 7,
   RF-C7-05). Después del inicio no cambia por retiros, suspensiones, descalificaciones ni cambios de participantes.
3. **Un único enlace de streaming por participante** (ciclo 8): la plataforma se detecta a partir del enlace.
4. **Automatización con Cloudflare Workers (plan gratuito)**: el Worker existente `sologae-scheduler` solo
   invoca endpoints protegidos de Vercel; no accede a Neon ni a Riot (ciclo 7, RF-C7-01).

### 2.1 Requerimientos eliminados del backlog

| Origen | Requerimiento eliminado |
|---|---|
| `SOLOGAE_CURRENT_STATUS.md` PAR-07 | Registro y control de pagos (tabla y herramienta) |
| `SOLOGAE_CURRENT_STATUS.md` CFG-07 / O9 | Invitados sin pago de inscripción (marca, exclusión del pozo) |
| Brechas de administración | Registro individual de pagos, estados de pago, conciliación, campo `is_guest` |
| RF-C6-13 / D9 | Identificación de invitados |

## 3. Ciclo 7 — Automatización y estabilidad operativa (APROBADO 20-dic-2026)

| RF | Requerimiento | Resultado |
|---|---|---|
| RF-C7-01 | Worker `sologae-scheduler` (Cloudflare, plan gratuito) | `workers/sologae-scheduler/`; crons desactivados |
| RF-C7-02 | `POST /api/jobs/ingest` | Reutiliza `runIngestion`; `SCHEDULER_SECRET` o `SNAPSHOT_SECRET` |
| RF-C7-03 | `POST /api/jobs/snapshot` y capturas cada 30 min | `rank_snapshot_captures`; `rank_snapshots` sin cambios |
| RF-C7-04 | Línea base del torneo | `tournament_baselines` (pending/captured/needs_review/error, aprobación con bloqueo) |
| RF-C7-05 | Pozo congelado (antiguo RF-C7-11) | `tournament_pool`; sin `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` |
| RF-C7-06 | Cliente de Riot configurable y resiliente | Ventanas, 429/Retry-After, 5xx/timeout con backoff, 401/403 aborta |
| RF-C7-07 | Sincronización por participante | Columnas aditivas en `participant_sync_status` |
| RF-C7-08 | Registro, estado, lease y alertas | `scheduled_job_*`; `GET /api/jobs/status`; alertas por Resend |
| RF-C7-09 | Procedimientos administrativos por script | `scripts/admin/*.mjs`; `docs/PROCEDIMIENTOS_ADMIN.md` |
| RF-C7-10 | Migraciones y pruebas | `scripts/sql/2027-01-c7-*.sql`, `/api/setup`, `tests/db/c7-automation.db.test.ts` |
| RF-C7-11 | Contacto/Resend y checklist de configuración | `docs/CONFIGURACION_CONTACTO.md`, `docs/CLOUDFLARE_SCHEDULER.md` |

Detalle: `docs/CYCLE_7_PLAN.md` y `docs/CYCLE_7_REPORT.md`.

## 4. Ciclo 8 — Streaming multiplataforma y Multistream (APROBADO 20-dic-2026)

| RF nuevo | Origen | Requerimiento |
|---|---|---|
| RF-C8-01 | antiguo RF-C7-03 | **Importación de participantes mediante CSV**: evoluciona `src/lib/participantImport.ts`; acepta la columna de enlace de streaming del formulario de Google |
| RF-C8-02 | antiguo RF-C7-12 | **Modelo de datos de streaming multiplataforma** (`stream_url`), ver §4.1 |
| RF-C8-03 | antiguo RF-C7-13 | **Detección, validación y normalización del enlace**, ver §4.2 |
| RF-MS-01 … RF-MS-16 | antiguo ciclo 8.1 | **Multistream**, ver §4.3 |

### 4.1 Evolución de `twitch_username` → `stream_url` (RF-C8-02)

**Situación actual:**
- `participants.twitch_username` (TEXT) se usa en 14 archivos: APIs `participants`, `player`, `twitch/live` e importación; `challenges*`, `leaderboardServer`, `participantLookup`; simulación.
- Además guarda el **marcador histórico `RETIRADO`**, que se lee en 13 lugares: eligibility, pozo, ranking, perfil, LiveBadge, TwitchService, `twitch/live`, DEMO, etc. Mezcla un estado competitivo con un identificador de canal.

**Propuesta (sin datos redundantes):**
1. **Columna nueva:** `participants.stream_url TEXT NULL`, que guarda el enlace canónico normalizado (`https://www.twitch.tv/usuario`, `https://kick.com/usuario`, `https://www.youtube.com/@usuario` o `…/channel/UC…`).
2. **Plataforma y usuario derivados, no almacenados:** se obtienen del enlace con una función pura compartida (`parseStreamUrl`). Si la integración del ciclo 8.1 necesita filtrar por plataforma en SQL, se usa una columna **generada** (`GENERATED ALWAYS AS … STORED`), que no puede quedar desincronizada.
3. **Backfill compatible:**
   - `stream_url = 'https://www.twitch.tv/' || twitch_username` cuando `twitch_username` es válido y distinto de `RETIRADO`.
   - Las filas con `RETIRADO` quedan con `competition_status = 'withdrawn'` (ya previsto en la migración RF-71) y `stream_url = NULL`.
4. **Transición:**
   - El código lee `stream_url`, y `twitch_username` queda de solo lectura.
   - Todos los usos de `RETIRADO` pasan a `competition_status`.
   - La columna antigua se elimina en el ciclo 9, después de verificar producción.
5. **Identificador del canal de YouTube:** si el ciclo 8.1 necesita un `channelId` resuelto desde `@handle`, se guarda como **caché** con su fecha de resolución, no como dato de entrada.

### 4.2 Reglas del enlace (RF-C8-03)

| Entrada | Resultado |
|---|---|
| `https://www.twitch.tv/usuario` (también `twitch.tv/usuario`, `m.twitch.tv`, http) | Twitch · `usuario` (4–25 caracteres `[A-Za-z0-9_]`) |
| `https://kick.com/usuario` (también `www.kick.com`) | Kick · `usuario` (formato a confirmar con la documentación oficial de Kick) |
| `https://www.youtube.com/@usuario` · `https://www.youtube.com/channel/UC…` (también `m.youtube.com`) | YouTube · handle o identificador de canal |
| Campo vacío | Sin canal asociado (transmitir no es obligatorio) |
| Otro dominio, enlace a un video o clip suelto, formato no admitido | Error de validación con un mensaje claro en el importador y en el formulario |

**Normalización:**
- `https`, minúsculas en el dominio.
- Sin parámetros de consulta, fragmentos ni barra final.

**Por confirmar:** formatos antiguos de YouTube (`/c/…`, `/user/…`) y `youtu.be`.

### 4.3 Multistream (RF-MS-01 … RF-MS-16)

Mockup aprobado funcionalmente por la organización. Depende de RF-C8-02/03.

#### RF-MS-01 — Página Multistream
- Evolucionar el botón **Modo Cine** de Inicio (`HomeStreams`, RF-132): al presionarlo, navegar a la nueva página exclusiva **`/multistream`**.
- La página está dedicada a ver simultáneamente las transmisiones de los participantes.
- Mantiene la identidad visual de SoloGae: estética oscura y colores del sitio.
- **No** reutiliza ni reactiva automáticamente `/live`, que sigue oculta (`FEATURES.tournamentsPage`).

#### RF-MS-02 — Stream principal
- Al entrar desde Inicio, el stream que el espectador estaba viendo se conserva como principal.
- El stream principal se puede cambiar desde la propia pantalla.

#### RF-MS-03 — Modo cuadrícula
- Las transmisiones seleccionadas se distribuyen en espacios equivalentes, todos los reproductores del mismo tamaño.
- La distribución se adapta a la cantidad seleccionada.
- Los videos no se deforman ni se recortan arbitrariamente.
- Aprovecha el espacio disponible respetando las restricciones de los reproductores.

#### RF-MS-04 — Modo lateral
- Stream principal a la izquierda, ocupando la mayor parte del espacio.
- Streams secundarios en una columna lateral derecha.
- La distribución se adapta al número de transmisiones.

#### RF-MS-05 — Modo inferior
- Stream principal en la sección superior.
- Streams secundarios debajo, en un tamaño menor.
- La distribución se adapta a la cantidad seleccionada.

#### RF-MS-06 — Una única transmisión
- Con una sola transmisión seleccionada, ocupa todo el espacio disponible.
- Sin espacios reservados para transmisiones inexistentes.
- Aplica en cualquiera de los tres modos.

#### RF-MS-07 — Selector unificado de transmisiones
**Forma:**
- Desplegable de selección múltiple con **un único listado** que mezcla a todos los participantes en directo en Twitch, Kick o YouTube (p. ej. "Twitch: Flyypy", "Twitch: Meeex", "YouTube: Diego", "Kick: …").
- Sin pestañas, grupos, secciones ni filtros por plataforma.

**Cada elemento muestra:**
- casilla de selección;
- avatar, cuando esté disponible;
- alias;
- icono oficial de la plataforma;
- espectadores, cuando estén disponibles.

**Comportamiento:**
- El botón muestra las seleccionadas sobre el total disponible (p. ej. `Directos 3/5`).
- El selector se abre y se cierra. Al cerrarlo, los reproductores ocupan el espacio liberado.

#### RF-MS-08 — Carga selectiva
- Solo se cargan los reproductores seleccionados.
- Al desmarcar una transmisión se retira su reproductor, se liberan sus recursos y la distribución se reorganiza.
- No se mantienen reproducciones innecesarias en segundo plano.

#### RF-MS-09 — Integración multiplataforma
- Reproducción simultánea de Twitch, Kick y YouTube con los **mecanismos oficiales** de cada plataforma: reproductores embebidos y APIs oficiales.
- No se usan APIs no oficiales cuando exista una alternativa oficial adecuada.
- Arquitectura común (adaptador por plataforma) para:
  - detección de transmisiones activas;
  - información del canal;
  - estado en directo;
  - espectadores (cuando estén disponibles);
  - reproductores;
  - manejo de errores.
- **A evaluar:**
  - restricciones y cuotas de cada API (p. ej. la cuota diaria de YouTube Data API v3 y el costo de las búsquedas de directos);
  - la API pública oficial de Kick;
  - caché en el servidor y frecuencia de actualización;
  - el `parent` requerido por el reproductor de Twitch.
- Credenciales exclusivamente en el servidor.

#### RF-MS-10 — Audio
- Los reproductores se inician silenciados.
- El audio se controla por reproductor, según las capacidades oficiales de cada uno.
- Al cambiar la distribución no se reinician los reproductores sin necesidad.

#### RF-MS-11 — Estados sin transmisiones
- Se reutiliza la animación de la televisión durmiendo (`src/components/HomeStreams/SleepingTv.tsx`).
- Dos escenarios con mensajes distintos:
  1. ningún participante está transmitiendo;
  2. hay transmisiones, pero ninguna está seleccionada.
- El selector sigue disponible mientras existan transmisiones activas.

#### RF-MS-12 — Actualización dinámica
- La disponibilidad se actualiza sin recargar la página.
- Si un participante deja de transmitir, su directo se retira de la distribución. Si era el principal, pasa a serlo otro stream visible o se muestra el estado vacío.
- Una transmisión nueva se agrega al selector **sin** activar su reproductor.

#### RF-MS-13 — Navegación y controles
- Controles:
  - volver a Inicio;
  - tres botones de modo (cuadrícula, lateral, inferior);
  - selector unificado;
  - indicador del stream principal;
  - pantalla completa cuando sea compatible;
  - iconos oficiales de Twitch, Kick y YouTube (respetando las guías de marca).
- Interfaz limpia, enfocada en maximizar el espacio de los reproductores.

#### RF-MS-14 — Compatibilidad
- Escritorio, móviles, modo simulación, DEMO y producción.
- Mocks con transmisiones ficticias de las tres plataformas, en escenarios de cero, una y varias transmisiones.

#### RF-MS-15 — Rendimiento
- Evaluar CPU, memoria y ancho de banda con múltiples reproductores.
- Evitar:
  - peticiones innecesarias;
  - reproducciones no seleccionadas;
  - recargas completas;
  - reinicios evitables;
  - consultas individuales excesivas a cada API (consultas por lotes y caché en el servidor).
- Considerar los tamaños mínimos y demás restricciones oficiales de los reproductores antes de definir las distribuciones responsive.

#### RF-MS-16 — Validaciones

| Grupo | Casos a cubrir |
|---|---|
| Cantidad y plataformas | Cero, una y dos o más transmisiones; múltiples plataformas simultáneas |
| Interacción | Cambio entre los tres modos; cambio del stream principal; selección y deselección |
| Cambios en vivo | Fin de una transmisión; aparición de una nueva |
| Errores y estados vacíos | Errores independientes por plataforma; animación `SleepingTv` |
| Entornos | Simulación y DEMO; pantallas de distintos tamaños |

## 5. Ciclo 9 — Integración y salida a producción (no iniciado)

**Heredado del Ciclo 7 (aprobado):** aplicar las migraciones `2026-12-c6-*` y `2027-01-c7-*` en producción (ya validadas en `sologae-testing`); clave de Riot que no expire cada 24 h y validación con Riot real; `SCHEDULER_SECRET` en Vercel y Cloudflare; `ALERT_EMAIL_TO`/Resend; desplegar el Worker y activar sus crons antes del 15-ene-2027; retirar el cron diario de Vercel; congelar el pozo y aprobar la línea base el 15-ene; revisar el cómputo de Neon durante el torneo.

| RF | Requerimiento | Notas |
|---|---|---|
| RF-C9-01 | **Integración de ramas** | `desarrollo` → `main` (y la DEMO si aplica). `feature/speedrun` contiene los ciclos 6 y 7 sin commit: la organización decide cómo integrarlos |
| RF-C9-02 | **Migraciones en producción** | Con respaldo y autorización: ciclo 6 (cierre), ciclo 7 (`2027-01-c7-*.sql`), ciclo 8 (`stream_url`) |
| RF-C9-03 | **Validación de la base de datos** | `pnpm test:db` en una rama aislada (pendiente desde el ciclo 6, D11; incluye `c7-automation.db.test.ts`) |
| RF-C9-04 | **Validación con Riot real** | Captura del cierre, ingesta y snapshots con la clave de producción |
| RF-C9-05 | **Configuración de producción** | `ADMIN_CLOSURE_SECRET`, `SCHEDULER_SECRET` (Vercel y Cloudflare), Resend y `ALERT_EMAIL_TO`, `RIOT_*` |
| RF-C9-06 | **Ensayo general** | Simulación en las fechas límite (15-ene y 16-feb) y checklist de producción |
| RF-C9-07 | **Publicación** | Despliegue autorizado; activar los Cron Triggers; retirar el cron de Vercel |

## 6. Ciclo 10 — Panel administrativo (no iniciado)

| RF nuevo | Origen | Requerimiento |
|---|---|---|
| RF-C10-01 | antiguo RF-C7-01 | **Panel administrativo privado** (`/admin`): `noindex`, sin enlaces públicos, inaccesible en DEMO |
| RF-C10-02 | antiguo RF-C7-02 | **Autenticación y autorización del administrador**: reemplaza el pegado manual de secretos Bearer sin debilitar el fallo cerrado; registro de acciones |
| RF-C10-03 | antiguo RF-C7-04 | **Alta y corrección de participantes** (Riot ID, alias, región, enlace de streaming) |
| RF-C10-04 | antiguo RF-C7-05 | **Estados competitivos**: `competition_status` como única fuente; retirar el marcador `RETIRADO` |
| RF-C10-05 | antiguo RF-C7-06 | **Advertencias** por participante (motivo, evidencia, fecha, responsable) |
| RF-C10-06 | antiguo RF-C7-07 | **Suspensiones** sobre `src/lib/suspensions.ts` |
| RF-C10-07 | antiguo RF-C7-08 | **Descalificaciones** con pérdida del derecho a premios |
| RF-C10-08 | antiguo RF-C7-09 | **Historial de sanciones** privado |
| RF-C10-09 | antiguo RF-C7-10 | **Detección y revisión privada de DuoQ** (sin sanción automática) |

Mientras no exista el panel, estas acciones se hacen con los procedimientos del ciclo 7
(`docs/PROCEDIMIENTOS_ADMIN.md`): sanciones con `scripts/admin/sanction.mjs`, pozo, línea base y cierre
con sus scripts.

## 7. Trazabilidad de la renumeración

| Antiguo | Nuevo | Comentario |
|---|---|---|
| RF-C8-01 Automatización de la captura del cierre | RF-C7-09 | El cierre sigue siendo manual (D2); se ejecuta con `scripts/admin/closure.mjs` sobre `/api/admin/closure` (sin cambios). Su automatización completa no se incluyó |
| RF-C8-02 Snapshots y cron confiables | RF-C7-01, RF-C7-02, RF-C7-03 | Worker cada 15/30 min, lease compartido con las rutas antiguas |
| RF-C8-03 Ritmo de ingesta y límites de Riot | RF-C7-06 | Configuración por entorno, ventanas y reintentos |
| RF-C8-04 Alertas operativas privadas | RF-C7-08 | Resend a `ALERT_EMAIL_TO`; solo logs si no está configurado |
| RF-C8-05 Rate limit global y resiliencia | RF-C7-06, RF-C7-08 | Resiliencia ante Riot y lease; el rate limit global por IP (TEC-03) sigue en `middleware.ts` sin cambios |
| RF-C8-06 Monitoreo y registros | RF-C7-07, RF-C7-08 | `scheduled_job_runs`, `GET /api/jobs/status`, columnas de sincronización |
| RF-C7-11 Congelamiento del pozo | RF-C7-05 | Implementado |
| RF-C7-03 CSV | RF-C8-01 | — |
| RF-C7-12 / RF-C7-13 `stream_url` | RF-C8-02 / RF-C8-03 | — |
| RF-MS-01 … RF-MS-16 (ciclo 8.1) | RF-MS-01 … RF-MS-16 (ciclo 8) | Sin cambios de contenido |
| RF-C7-01, 02, 04 … 10 | RF-C10-01 … RF-C10-09 | Ver §6 |
| RF-C7-14 Migraciones y pruebas | RF-C7-10 (ciclo 7) y en cada ciclo | Cada ciclo trae sus migraciones y pruebas |
