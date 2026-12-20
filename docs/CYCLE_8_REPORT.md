# Ciclo 8 — Informe: Streaming multiplataforma y Multistream

> 2026-12-20 · Rama `feature/speedrun` (sin commit). Sin despliegues ni migraciones en producción.
> Requerimientos: RF-C8-01…03 y RF-MS-01…16 (`docs/PLANIFICACION_CICLOS.md` §4).
> Estado: **APROBADO (20-dic-2026).** Los pendientes de integración real (§6) pasan al ciclo 9.

## 1. Implementado

| RF | Implementación |
|---|---|
| RF-C8-02 | `participants.stream_url` (migración aditiva `scripts/sql/2027-02-c8-stream-url.sql` + `/api/setup`).<br>• `twitch_username` se conserva (eliminación: ciclo 9).<br>• Sin backfill, porque las migraciones no actualizan datos: con `stream_url` NULL se usa el usuario de Twitch heredado (`resolveParticipantStream`). |
| RF-C8-03 | `src/lib/streams/streamUrl.ts`: detecta Twitch, Kick y YouTube, valida y normaliza.<br>• Normalización: https, sin parámetros ni barra final.<br>• YouTube: `@handle` o `/channel/UC…`.<br>• Rechaza videos, clips, `youtu.be`, `/c/` y `/user/`, otros dominios y "RETIRADO".<br>• Un usuario suelto se interpreta como Twitch. |
| RF-C8-01 | Importador CSV con una sola columna `stream` (acepta los encabezados antiguos `twitch`, `twitch_username`, …).<br>• Plataforma deducida del enlace; vacío permitido.<br>• Guarda `stream_url` y, si es Twitch, también `twitch_username`.<br>• Sin la migración, inserta como antes.<br>• Se actualizaron la plantilla y la vista previa ("Stream"). |
| RF-MS-09 | `/api/twitch/live` (misma ruta, ahora multiplataforma) consulta cada plataforma por separado, en lotes y con caché propia:<br>• Twitch (Helix, 100 por lote, 60 s).<br>• Kick (API pública oficial, `client_credentials`, 50 por lote, 60 s; `src/lib/streams/kick.ts`).<br>• YouTube (Data API v3 sin `search.list`: `channels` con caché de 24 h + `playlistItems` + `videos`, 120 s; `src/lib/streams/youtube.ts`).<br><br>Estado por plataforma en `platforms` (`ok`/`error`/`unconfigured`): el fallo de una no oculta las demás. Los retirados se excluyen por `competition_status = 'withdrawn'`.<br><br>Reproductores oficiales:<br>• `player.twitch.tv` (`parent`);<br>• `player.kick.com`;<br>• `youtube-nocookie.com/embed` (`enablejsapi`). |
| RF-MS-01/13 | Página `/multistream` (`src/components/Multistream`) con:<br>• botón Volver (página anterior o Inicio);<br>• tres botones de distribución;<br>• selector «Directos n/total»;<br>• pantalla completa (si el navegador la admite).<br><br>«Modo Cine» de Inicio ahora navega a `/multistream?principal=<plataforma:canal>`. `/live` sigue oculta. |
| RF-MS-02 | El stream que se veía en Inicio entra como principal; se cambia con «★ Principal» en cada reproductor. |
| RF-MS-03…06 | `src/lib/streams/multistreamLayout.ts` (lógica pura):<br>• cuadrícula de celdas iguales;<br>• principal a la izquierda con columna derecha;<br>• principal arriba con franja inferior;<br>• con una sola transmisión, ocupa todo en cualquier modo.<br><br>Reproductores 16:9 sin recortes. En móvil: filas automáticas, máximo 2 columnas, y el modo lateral pasa a «principal arriba». |
| RF-MS-07/08 | Lista única mezclada con casilla, avatar o inicial, alias, icono de plataforma y espectadores.<br>• Solo se montan los seleccionados; desmarcar elimina el iframe.<br>• Al entrar se cargan hasta 4; el máximo simultáneo es 9. |
| RF-MS-10 | Todo inicia silenciado.<br>• YouTube: botón de audio por reproductor (API oficial `mute`/`unMute`).<br>• Twitch y Kick: el audio se activa desde su propio reproductor.<br>• Cambiar de distribución o de principal no vuelve a montar ni recarga los iframes: el orden del DOM es estable y el `src` queda fijo. |
| RF-MS-11 | `SleepingTv` con dos mensajes: «No hay participantes en directo» y «No hay transmisiones seleccionadas». |
| RF-MS-12 | Sondeo existente (~90 s): la transmisión que termina sale de la selección y se reorganiza la distribución; la nueva aparece en «Directos» sin cargarse. |
| RF-MS-14 | Escritorio y móvil.<br>• Simulación: las transmisiones ficticias alternan Twitch, Kick y YouTube. El interceptor responde Kick y YouTube; el reproductor local indica la plataforma y acepta `mute`/`unMute`. El panel tiene «Falla solo: Twitch/Kick/YouTube».<br>• DEMO: sin cambios (solo Twitch, flyypy). |

## 1b. Ajustes tras la revisión visual (20-dic-2026)

| Tema | Cambio |
|---|---|
| Distribuciones | `planLayout` calcula el rectángulo 16:9 de cada reproductor según el ancho del escenario y el alto de la ventana bajo la barra superior (también en pantalla completa). Separación uniforme de 10 px, sin huecos.<br>• **Cuadrícula:** elige las columnas que dan el reproductor más grande; las filas incompletas quedan centradas (3 → 2 + 1 centrado; 5 → 3 + 2 centrados).<br>• **Principal a la izquierda:** secundarios alineados con el borde superior del principal, consecutivos y del mismo tamaño.<br>• **Principal arriba:** franja centrada bajo el principal, con secundarios juntos y del mismo tamaño.<br>• **Una sola transmisión:** ocupa todo el ancho o alto disponible.<br>• Los reproductores se posicionan en absoluto dentro del mismo contenedor: cambiar de modo no los recarga.<br>• Barra de cada reproductor compacta en tamaños pequeños, sin superposiciones. |
| Mínimos oficiales | En escritorio ningún reproductor baja de 400 px de ancho (mínimo de Twitch; YouTube exige 200×200). Si no caben, el escenario crece hacia abajo (desplazamiento vertical), nunca hacia los lados. Ejemplo: lateral con 5 secundarios. |
| Perfil | La insignia «En vivo», el enlace al canal y el chip «Creador de contenido» funcionan con Twitch, Kick y YouTube.<br>• Usan `stream_url`, con `twitch_username` como respaldo.<br>• Reutilizan la consulta compartida `/api/twitch/live`, sin consultas por participante. |
| Audio Twitch | Reproductor interactivo oficial (`player.twitch.tv/js/embed/v1.js`, `Twitch.Player`): `setMuted`, `getMuted` (estado real) y `setVolume(0.5)` si el volumen era 0. Si el script no carga, se usa el iframe oficial con su control nativo.<br>YouTube sin cambios. Kick conserva su control nativo, porque no hay una API oficial de control externo. |
| Límite de 9 | La lista muestra a todos los participantes en directo. Al intentar un décimo, aparece el aviso «Máximo 9 transmisiones simultáneas. Quita una para agregar otra.» (`role="alert"`). |
| Cuota de YouTube | Si YouTube responde `quotaExceeded`/`dailyLimitExceeded`, se suspenden sus consultas 1 h. Con 429/`rateLimitExceeded` se suspenden 5 min y con errores 5xx, 2 min. Mientras tanto YouTube figura como `error` y Twitch y Kick siguen funcionando: `Promise.allSettled` y estado por plataforma. |

## 1c. Ajustes finales (20-dic-2026)

| Tema | Cambio |
|---|---|
| Navegación | Menú: Inicio, Ranking, Desafíos, Premios, Reglamento. Nueva página `/premios` con pozo, distribución, condiciones, reparto, redistribución y acumulación; Desafíos conserva líderes, clasificaciones y montos por categoría. Se eliminó «Comunidad» con su contador y su panel. |
| Inicio | La tarjeta del pozo lleva a `/premios`. La predicción resumida lleva a `/ranking#prediccion`; la predicción se mantiene en Ranking. Transmisiones y Modo Cine, sin cambios. |
| Calendario de constancia | Ocupa todo el ancho, con 7 columnas iguales y celdas rectangulares. Solo CSS. |
| Reglamento (web y PDF) | Nueva sección «9. Verificación de identidad competitiva y juego limpio», con las tres modalidades (transmisión pública, Discord, check-in/check-out por sesión).<br>• Las secciones 9–14 pasan a 10–15 y se actualizaron las referencias cruzadas.<br>• Sin sanciones nuevas, sin cambios en el CSV y sin automatización: la gestión de Discord es manual.<br>• PDF regenerado (8 páginas) y concordancia verificada. |
| Simulación tras recompilar | **Causa:** en `next dev`, cada recompilación ejecuta `resetFetch()` (`next/dist/server/lib/router-server.js`), que restaura el `fetch` original. El interceptor quedaba marcado como instalado y no se reponía, así que las consultas salían a los servicios reales y respondían 401.<br>**Solución:** `globalThis.fetch` pasa a ser una propiedad con getter/setter. Todo `fetch` que se asigne (el original, o el envoltorio de caché de Next) queda detrás del filtro simulado.<br>• Sin alternativa real: un host no simulado se bloquea.<br>• Neon usa el emulador SQL y Resend queda bloqueado.<br>• Producción no cambia: el código solo se instala en simulación o DEMO. |

## 2. Pruebas ejecutadas (validación acotada)

| Prueba | Resultado |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm lint:e2e` | OK |
| Unitarias afectadas (streams, enlaces, distribuciones, cuota de YouTube, ruta de directos, importador, HomeStreams, perfil, simulación/DEMO) | **164/164** (22 archivos) tras los ajustes; 167/167 en la entrega inicial |
| E2E `req-c8-multistream` (0, 1, 2, 3, 4, 6 y 9+1 streams; perfil Kick/YouTube; audio Twitch y YouTube; desktop + mobile) | **30/30** (tras los ajustes) |
| E2E `req-rf132-modo-cine` (actualizada) | **12/12** |
| E2E simulación `req-rf89-modo-simulacion` | **21 pasaron, 1 omitida, 0 fallas** |
| `pnpm test:db` en `sologae-testing` (migración aplicada dos veces, idempotente) | **24/24** (+3 de `c8-stream-url`); sin restos ficticios |
| `pnpm build:isolated` → `pnpm mock:check-bundle` | OK (`/multistream` 9,1 kB, 124 kB First Load) / OK |

No se ejecutó la suite histórica completa (por instrucción).

**Pruebas modificadas (regla reemplazada):**
- `req-rf132-modo-cine.spec.ts`: «Modo Cine» ya no amplía el reproductor en Inicio, sino que abre Multistream.
- `participantImport.test.ts` y `import/route.test.ts`: la columna `twitch` pasa a `stream` y el INSERT incluye `stream_url`. `normalizeTwitchInput` fue reemplazada por `parseStreamUrl`, con casos equivalentes y nuevos.
- Fixtures de `LiveStream`: se agregaron `key`, `platform`, `channelUrl` y `videoId`.
- `multistreamLayout.test.ts`: los casos de `grid-row`/`grid-column` se reemplazaron por geometría: centrado, separación, 16:9, sin superposición y mínimo de 400 px.
- `req-rf132-modo-cine.spec.ts`: el simulador del reproductor ahora también responde el script de Twitch (sin API, así que prueba el respaldo con iframe).

## 3. Variables nuevas (sin valores)

`KICK_CLIENT_ID`, `KICK_CLIENT_SECRET`, `YOUTUBE_API_KEY`: solo servidor, documentadas en `.env.example`.
- Sin ellas, la plataforma figura como `unconfigured` y las demás siguen funcionando.
- La simulación y el build aislado usan valores inertes.

## 4. Cuotas y requisitos de cada plataforma

- **Twitch:** sin cambios. Token de aplicación; `/helix/streams` en lotes de 100.
- **Kick:** API pública oficial con token de aplicación (`id.kick.com`, `client_credentials`). `GET /public/v1/channels?slug=` en lotes de 50.
  - **Por verificar con la cuenta real:** el esquema de respuesta (`stream.is_live`, `viewer_count`), el límite de solicitudes, y que el reproductor `player.kick.com` funcione embebido.
- **YouTube:** cuota de 10.000 unidades/día. Sin `search.list`, que cuesta 100 unidades por llamada.
  - Costo por consulta: ~1 unidad por canal más 1 por cada 50 videos.
  - Con 3 canales de YouTube y caché de 120 s: ~2.900 unidades/día.
  - Detección por la lista de subidas: un directo programado como no listado podría no aparecer. Si ocurre, revisar en el ciclo 9.

## 5. Decisiones tomadas

1. Se mantiene la ruta `/api/twitch/live`, ahora multiplataforma, para no tocar la simulación, la DEMO ni las pruebas que la usan.
2. **Sin backfill** en la migración (la política del proyecto prohíbe `UPDATE` en migraciones): la lectura usa `stream_url` y, si falta, `twitch_username`.
   - Los participantes con el marcador histórico `RETIRADO` deben quedar con `competition_status = 'withdrawn'`, mediante el script de sanciones o estado.
   - Los usos heredados de `RETIRADO` en ranking y perfil se conservan hasta el ciclo 9.
3. **Audio:** botón propio en YouTube (API del iframe) y Twitch (API JavaScript oficial). Kick usa su control nativo.
4. **Carga inicial:** hasta 4 reproductores al entrar y máximo 9 simultáneos (CPU y ancho de banda).
5. Iconos de plataforma: SVG propios simplificados en los colores de marca. Reemplazables por los logotipos oficiales si la organización lo requiere.
6. **Perfil del jugador:** multiplataforma (ajuste 1b).
7. **Mínimo de 400 px de ancho:** un reproductor 16:9 de 400 px mide 225 px de alto, menos que los 300 px que indica Twitch para la reproducción automática. Exigir 400×300 dejaría solo 2 columnas en 1440 px.
   - Se puede subir `MIN_TILE_WIDTH` a 534 si la validación real lo requiere (ciclo 9).

## 6. Pendientes reales (ciclo 9)

- **Producción:**
  - aplicar `2027-02-c8-stream-url.sql`;
  - configurar `KICK_*` y `YOUTUBE_API_KEY` en Vercel;
  - validar con canales reales de Kick y YouTube (APIs y reproductores embebidos).
- **Twitch:** verificar en producción la reproducción automática silenciada de reproductores pequeños (mínimo 400×300).
- **Datos:** fijar `competition_status = 'withdrawn'` en los retirados que aún usan el marcador `RETIRADO`.
- **Limpieza:** eliminar `twitch_username` y los usos de `RETIRADO`.

## 7. Validación manual

1. `pnpm dev:mock` y abrir http://localhost:3101. En Inicio, la lista mezcla Twitch, Kick y YouTube (icono por fila).
2. Elegir un stream y pulsar «Modo Cine»: se abre `/multistream` con ese stream como «Principal».
3. Probar Cuadrícula, Principal a la izquierda y Principal arriba. Los reproductores no se reinician.
4. Pulsar «★ Principal» en otro reproductor.
5. En «Directos n/total»:
   - desmarcar o marcar transmisiones;
   - desmarcar todas: aparece «No hay transmisiones seleccionadas».
6. En el panel de simulación, «Twitch (sin recargar)»:
   - Streams 0: aparece «No hay participantes en directo»;
   - 1: una sola transmisión ocupa todo;
   - 6: aparecen nuevas en «Directos» sin cargarse;
   - «Falla solo: Kick»: aviso y las demás siguen.
7. YouTube: botón 🔇/🔊 en su barra.
8. Pantalla completa y «Volver». En móvil, la vista se adapta.

**Ajustes finales (1c):**
- typecheck y lint: OK.
- Unitarias de simulación y predicción: 63/63, incluida la nueva `fetchReset.test.ts`, que reproduce `resetFetch` y el envoltorio de Next.
- E2E del reglamento, PDF, páginas informativas, cierre y categorías: pasan, con 1 caso omitido por diseño. Se agregaron los casos de juego limpio y del enlace de la predicción.
- Pruebas modificadas porque la regla cambió:
  - índice del reglamento: de 15 a 16 enlaces;
  - el PDF pasa de 7 a 8 páginas;
  - el filtro de datos bancarios busca `RUT` como palabra completa, porque «disfrutar» lo activaba por error.
- Simulación: 15 recompilaciones reales con `pnpm dev:mock` sin errores 401 ni accesos externos; streams, ranking y páginas responden con datos ficticios.

