# Planificación de los ciclos 7 a 9

> **Reemplazado por [`docs/PLANIFICACION_CICLOS.md`](PLANIFICACION_CICLOS.md)** (2026-12-19: ciclo 7 = automatización, 8 = streaming y Multistream, 9 = producción, 10 = panel administrativo). Este archivo se conserva solo como referencia histórica.

> 2026-12-19 · Decisiones de la organización al cierre del ciclo 6. **Ningún ciclo posterior al 6 está iniciado**:
> el ciclo 7 requiere autorización expresa. Seguimiento de estados: `docs/TAREAS_PENDIENTES.md`.

## 1. Estructura de ciclos y dependencias

| Ciclo | Objetivo | Depende de | Condición de entrada |
|---|---|---|---|
| **6** | Reglamento, premios y cierre del torneo | — | En validación manual final |
| **7** | Administración y preparación del streaming multiplataforma | 6 aprobado | Autorización expresa; migraciones en una rama Neon aislada |
| **8** | Automatización y estabilidad operativa | 7 (panel, estados, pozo congelado) | Ciclo 7 aprobado |
| **8.1** | Integración multiplataforma y Multistream | 7 (RF-C7-12/13: modelo `stream_url`) | Ciclo 7 aprobado; credenciales oficiales de Kick y YouTube |
| **9** | Integración y salida a producción | 6, 7, 8 y 8.1 | Clave de producción de Riot; respaldo y autorización de migraciones |

- 8 y 8.1 pueden avanzar en paralelo: comparten solo la base del ciclo 7.
- **Fechas críticas:** recolección de pagos desde el 10-ene-2027 e inicio el 15-ene-2027. Si 8.1 no llega a tiempo, el ciclo 9 puede salir con Twitch, que es lo que funciona hoy, y publicar 8.1 después sin afectar las reglas.

## 2. Decisiones que cambian el alcance

1. **Sin invitados gratuitos ni gestión de pagos.**
   - Todo participante registrado en la base de datos tiene la inscripción confirmada y aporta $15.000 al pozo. La organización cobra fuera del sitio.
   - Esto **reemplaza D9** del ciclo 6. El reglamento y el PDF ya no mencionan invitados.
2. **Pozo = participantes confirmados × inscripción**, congelado al inicio del torneo.
   - Después del inicio, los retiros, suspensiones, descalificaciones o cambios de participantes no lo alteran.
   - La implementación corresponde al ciclo 7 (RF-C7-11).
3. **Un único enlace de streaming por participante.** La plataforma (Twitch, Kick o YouTube) se detecta a partir del enlace.

### 2.1 Requerimientos eliminados del backlog

Se eliminan por decisión de la organización; no se agregan tablas ni columnas para ellos:

| Origen | Requerimiento eliminado |
|---|---|
| `SOLOGAE_CURRENT_STATUS.md` PAR-07 | Registro y control de pagos (tabla y herramienta) |
| `SOLOGAE_CURRENT_STATUS.md` CFG-07 / O9 | Invitados sin pago de inscripción (marca, exclusión del pozo) |
| `SOLOGAE_CURRENT_STATUS.md` backlog 9 | "Invitados y registro de pagos (tabla + herramienta mínima; pozo = pagos confirmados)" |
| Propuesta anterior del ciclo 7 | "Invitados y pagos (migración nueva)" |
| Brechas de administración | Registro individual, confirmación, estados de pago, historial de transacciones, conciliación, panel de pagos, campo `is_guest` |
| RF-C6-13 / D9 | Identificación de invitados en el ciclo 7 |

### 2.2 Uso actual de `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` y plan de reemplazo

**Situación actual (sin cambios en este ciclo):**

| Lugar | Uso |
|---|---|
| `src/constants/edition.ts:61` | `CONFIRMED_PAYMENTS`: número global que se incrusta en el build, por lo que cambiarlo exige volver a desplegar |
| `src/hooks/usePrizeDistribution.ts` | Si existe → pozo "confirmado"; si no → "estimado" con `countActiveParticipants` (activos sin el marcador `RETIRADO`) |
| `src/lib/closure/results.ts` | Pozo con el que se aprueba el cierre (queda fijado en `tournament_results`) |
| `next.config.ts:29`, `scripts/dev-mock.mjs` | Simulación: deriva el valor de `mocks/data/payments.json` |
| `src/mock/client/MockPanel.tsx` | Botón "Fijar pagos confirmados" |
| Textos de la UI | "Pagos confirmados", "Calculado con los pagos confirmados por la organización" (`Challenges`, Inicio) |

**Problemas:**
- Requiere volver a desplegar para cambiar el valor.
- La estimación baja cuando alguien se retira, porque solo cuenta activos.
- El término "pagos" ya no corresponde.

**Plan (RF-C7-11):**
1. **Pozo vigente:** participantes confirmados de la edición × `ENTRY_FEE_CLP`, calculado en el servidor desde la base de datos (sin variable de build).
2. **Congelamiento:**
   - Al inicio del torneo, la administración congela el pozo con una acción protegida e idempotente: guarda la cantidad de participantes, el monto, la fecha y el responsable.
   - Desde ese momento, el sitio y el cierre usan solo el valor congelado.
   - El dato del pozo congelado no es un dato de pagos: lo admite la decisión 2.
3. **Retiro de la variable:**
   - Se eliminan `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`, `CONFIRMED_PAYMENTS` y `mocks/data/payments.json`.
   - El panel de simulación pasa a "Congelar pozo".
   - Los textos cambian de "pagos confirmados" a "participantes confirmados".
4. **Cierre:** `computeFinalResults` toma el pozo congelado; si no existe, rechaza la aprobación.
5. **Decisión pendiente:** qué filas cuentan como "confirmadas" (¿todas las de la edición, incluidas las ocultas con `active = false`?).

## 3. Ciclo 7 — Administración y preparación del streaming multiplataforma

Fuera de alcance: pagos e invitados.

| ID | Requerimiento | Notas |
|---|---|---|
| RF-C7-01 | **Panel administrativo privado** (`/admin`) | `noindex`, sin enlaces públicos, inaccesible en DEMO |
| RF-C7-02 | **Autenticación y autorización del administrador** | Sesión segura; reemplaza el pegado manual de secretos Bearer (`ADMIN_IMPORT_SECRET`, `ADMIN_CLOSURE_SECRET`) sin debilitar el fallo cerrado; registro de acciones |
| RF-C7-03 | **Importación de participantes mediante CSV** | Evoluciona `src/lib/participantImport.ts`. Acepta la columna de enlace de streaming del formulario de Google (sin columna de plataforma) |
| RF-C7-04 | **Alta y corrección de participantes** | Riot ID, alias, región y enlace de streaming; validación y vista previa |
| RF-C7-05 | **Estados competitivos** | `competition_status` como única fuente. Migrar los usos del marcador `twitch_username = 'RETIRADO'` (ver §3.1) |
| RF-C7-06 | **Advertencias** | Registro por participante (motivo, evidencia, fecha, responsable) |
| RF-C7-07 | **Suspensiones** | Sobre `src/lib/suspensions.ts`; reglas del reglamento §11 |
| RF-C7-08 | **Descalificaciones** | Con pérdida del derecho a premios (`prize_eligible`) |
| RF-C7-09 | **Historial de sanciones** | Privado; sin exponer evidencias en APIs públicas |
| RF-C7-10 | **Detección y revisión privada de DuoQ** | Coincidencias reiteradas → cola de revisión; sin sanción automática (reglamento §10) |
| RF-C7-11 | **Congelamiento del pozo al inicio** | Ver §2.2 |
| RF-C7-12 | **Modelo de datos de streaming multiplataforma** | Ver §3.1 |
| RF-C7-13 | **Detección, validación y normalización del enlace** | Ver §3.2 |
| RF-C7-14 | **Migraciones y pruebas** | Scripts idempotentes; `pnpm test:db` en una rama aislada; unitarias, E2E y simulación |

### 3.1 Evolución de `twitch_username` → `stream_url` (RF-C7-12)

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

### 3.2 Reglas del enlace (RF-C7-13)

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

## 4. Ciclo 8 — Automatización y estabilidad operativa

| ID | Requerimiento | Notas |
|---|---|---|
| RF-C8-01 | **Automatización de la captura del cierre** (D2) | Tarea programada sobre el procedimiento manual del ciclo 6 (idempotente y reanudable) |
| RF-C8-02 | **Snapshots y cron confiables** | Revisión de `/api/snapshot` y `/api/ingest-matches`; detección de ejecuciones fallidas |
| RF-C8-03 | **Ritmo de ingesta y límites de Riot** | Presupuesto de llamadas por ciclo con la clave de producción; reintentos |
| RF-C8-04 | **Alertas operativas privadas** | Fallos de cron o ingesta, datos atrasados, errores de Riot |
| RF-C8-05 | **Rate limit global y resiliencia** | TEC-03; degradación controlada ante caídas de terceros |
| RF-C8-06 | **Monitoreo y registros** | Sin datos personales ni secretos en los logs |

## 5. Ciclo 8.1 — Integración multiplataforma y Multistream

Mockup aprobado funcionalmente por la organización. Depende de RF-C7-12/13.

### RF-MS-01 — Página Multistream
- Evolucionar el botón **Modo Cine** de Inicio (`HomeStreams`, RF-132): al presionarlo, navegar a la nueva página exclusiva **`/multistream`**.
- La página está dedicada a ver simultáneamente las transmisiones de los participantes.
- Mantiene la identidad visual de SoloGae: estética oscura y colores del sitio.
- **No** reutiliza ni reactiva automáticamente `/live`, que sigue oculta (`FEATURES.tournamentsPage`).

### RF-MS-02 — Stream principal
- Al entrar desde Inicio, el stream que el espectador estaba viendo se conserva como principal.
- El stream principal se puede cambiar desde la propia pantalla.

### RF-MS-03 — Modo cuadrícula
- Las transmisiones seleccionadas se distribuyen en espacios equivalentes, todos los reproductores del mismo tamaño.
- La distribución se adapta a la cantidad seleccionada.
- Los videos no se deforman ni se recortan arbitrariamente.
- Aprovecha el espacio disponible respetando las restricciones de los reproductores.

### RF-MS-04 — Modo lateral
- Stream principal a la izquierda, ocupando la mayor parte del espacio.
- Streams secundarios en una columna lateral derecha.
- La distribución se adapta al número de transmisiones.

### RF-MS-05 — Modo inferior
- Stream principal en la sección superior.
- Streams secundarios debajo, en un tamaño menor.
- La distribución se adapta a la cantidad seleccionada.

### RF-MS-06 — Una única transmisión
- Con una sola transmisión seleccionada, ocupa todo el espacio disponible.
- Sin espacios reservados para transmisiones inexistentes.
- Aplica en cualquiera de los tres modos.

### RF-MS-07 — Selector unificado de transmisiones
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

### RF-MS-08 — Carga selectiva
- Solo se cargan los reproductores seleccionados.
- Al desmarcar una transmisión se retira su reproductor, se liberan sus recursos y la distribución se reorganiza.
- No se mantienen reproducciones innecesarias en segundo plano.

### RF-MS-09 — Integración multiplataforma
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

### RF-MS-10 — Audio
- Los reproductores se inician silenciados.
- El audio se controla por reproductor, según las capacidades oficiales de cada uno.
- Al cambiar la distribución no se reinician los reproductores sin necesidad.

### RF-MS-11 — Estados sin transmisiones
- Se reutiliza la animación de la televisión durmiendo (`src/components/HomeStreams/SleepingTv.tsx`).
- Dos escenarios con mensajes distintos:
  1. ningún participante está transmitiendo;
  2. hay transmisiones, pero ninguna está seleccionada.
- El selector sigue disponible mientras existan transmisiones activas.

### RF-MS-12 — Actualización dinámica
- La disponibilidad se actualiza sin recargar la página.
- Si un participante deja de transmitir, su directo se retira de la distribución. Si era el principal, pasa a serlo otro stream visible o se muestra el estado vacío.
- Una transmisión nueva se agrega al selector **sin** activar su reproductor.

### RF-MS-13 — Navegación y controles
- Controles:
  - volver a Inicio;
  - tres botones de modo (cuadrícula, lateral, inferior);
  - selector unificado;
  - indicador del stream principal;
  - pantalla completa cuando sea compatible;
  - iconos oficiales de Twitch, Kick y YouTube (respetando las guías de marca).
- Interfaz limpia, enfocada en maximizar el espacio de los reproductores.

### RF-MS-14 — Compatibilidad
- Escritorio, móviles, modo simulación, DEMO y producción.
- Mocks con transmisiones ficticias de las tres plataformas, en escenarios de cero, una y varias transmisiones.

### RF-MS-15 — Rendimiento
- Evaluar CPU, memoria y ancho de banda con múltiples reproductores.
- Evitar:
  - peticiones innecesarias;
  - reproducciones no seleccionadas;
  - recargas completas;
  - reinicios evitables;
  - consultas individuales excesivas a cada API (consultas por lotes y caché en el servidor).
- Considerar los tamaños mínimos y demás restricciones oficiales de los reproductores antes de definir las distribuciones responsive.

### RF-MS-16 — Validaciones

| Grupo | Casos a cubrir |
|---|---|
| Cantidad y plataformas | Cero, una y dos o más transmisiones; múltiples plataformas simultáneas |
| Interacción | Cambio entre los tres modos; cambio del stream principal; selección y deselección |
| Cambios en vivo | Fin de una transmisión; aparición de una nueva |
| Errores y estados vacíos | Errores independientes por plataforma; animación `SleepingTv` |
| Entornos | Simulación y DEMO; pantallas de distintos tamaños |

## 6. Ciclo 9 — Integración y salida a producción

| ID | Requerimiento | Notas |
|---|---|---|
| RF-C9-01 | **Integración de ramas** | `desarrollo` → `main`, incluida la DEMO si aplica; `feature/speedrun` no se toca sin indicación |
| RF-C9-02 | **Migraciones en producción** | Con respaldo y autorización: ciclo 6 (cierre), ciclo 7 (administración, pozo, `stream_url`) y retiro de `twitch_username` |
| RF-C9-03 | **Validación de la base de datos** | `pnpm test:db` en una rama aislada (pendiente desde el ciclo 6, D11) |
| RF-C9-04 | **Validación con Riot real** | Captura del cierre e ingesta con la clave de producción (pendiente desde el ciclo 6) |
| RF-C9-05 | **Configuración de producción** | `ADMIN_CLOSURE_SECRET`, credenciales de administración y de streaming, Resend |
| RF-C9-06 | **Ensayo general** | Simulación en las fechas límite (10-ene, 15-ene, 16-feb) y checklist de producción |
| RF-C9-07 | **Publicación** | Despliegue autorizado; verificación posterior |
