# Modo simulación (datos ficticios) — RF-84 … RF-89

Permite recorrer **toda** la aplicación SoloGae con datos ficticios, sin base de datos, sin Riot y
sin Twitch. Usa las mismas páginas, componentes, estilos y **la misma lógica de negocio** (rutas de
la API, cálculo de desafíos, rachas, KDA, constancia, Perseverancia, pozo y sorteo). Solo se
sustituyen las fuentes de datos.

## 1. Iniciar

```bash
pnpm dev:mock
```

- URL: **http://localhost:3101** (si el puerto está ocupado usa el siguiente libre y lo indica en la consola).
- La primera carga de cada página tarda unos segundos (compilación de desarrollo).
- Si no existen los datos (`mocks/data/matches.json`), se generan automáticamente.
- En pantalla aparece el distintivo **MODO SIMULACIÓN** (abajo a la izquierda). Solo existe en este modo.

**Detener:** `Ctrl+C` en la terminal. **Volver al modo normal:** `pnpm dev` (no cambia nada; no comparten
carpeta de compilación: la simulación compila en `.next-mock/`). No ejecutar `pnpm dev:mock` y
`pnpm test:e2e:mock` a la vez (ambos usan `.next-mock/`).

## 2. Datos ficticios

| Archivo | Contenido |
|---|---|
| `mocks/data/event.json` | Evento simulado: **15-ene-2027 21:00 → 14-feb-2027 21:00 (hora de Chile), 31 fechas**, semilla, fecha simulada inicial |
| `mocks/data/participants.json` | 20 participantes (Riot ID `<nombre>#SIM`, PUUID `sim-puuid-…`), rango inicial, estado, caso que representa (`scenario`) |
| `mocks/data/matches.json` | ~3.950 partidas (cola 420) con todos los campos que usa la app y la plantilla de 10 jugadores |
| `mocks/data/snapshots.json` | ~555 snapshots diarios (máx. 640) |
| `mocks/data/streams.json` | 6 canales ficticios `sim_*` (3 en directo al inicio) |
| ~~`mocks/data/payments.json`~~ | Eliminado en el ciclo 7 (RF-C7-05): el pozo se calcula con los participantes confirmados (no retirados) |
| `mocks/data/sanctions.json` | Advertencia, suspensión y descalificación de ejemplo |
| `mocks/data/draws.json` | Sorteos registrados (vacío al inicio) |
| `mocks/generate.ts` / `mocks/types.ts` | Generador reproducible y tipos |

Las fechas reales del torneo (`.env*`) **no se modifican**: las del evento simulado solo existen en el
proceso de `pnpm dev:mock`.

### Regenerar

```bash
pnpm mock:generate                       # semilla por defecto 20270115 (mismo resultado siempre)
pnpm mock:generate -- --seed=12345       # otra semilla
pnpm mock:generate -- --scale=1.3        # más partidas (los casos exactos 99/100/101 no cambian)
pnpm mock:generate -- --start=2027-01-15 --days=32
```

Recargar la página **no** regenera nada. Tras regenerar con el servidor en marcha, pulsa
**Restablecer simulación** (vuelve a leer los JSON) o reinicia `pnpm dev:mock`.

### Participantes y casos especiales

| Participante | Caso |
|---|---|
| Aurora Boreal (KR, Maestro) | 400 partidas; líder de Especialista (Ahri); racha de 12 |
| Kraken Azul / Kraken Rojo (EUW, Diamante/Esmeralda) | Gemelos de KDA: mismo K/D/A partida a partida salvo una muerte → empate exacto con el escenario *Empate en Mejor KDA* |
| Racha Dorada / Racha Plateada (LAS) | Mejor racha 14 y segunda 9 (Plateada: 13 por una derrota) → empate en mejor, segunda y KDA de racha con *Empate en Mejor Racha* |
| Constante Eterno / Constante Fiel (LAN) | 31/31 días y 30/31 (día 18 con 2 partidas) → empate con *Empate en El Constante* |
| Dúo Sur A / Dúo Sur B (LAS) | Juegan juntos: mismo rango y LP; mismas victorias con su principal (Caitlyn/Lulu) |
| Umbral 99 / 100 / 101 (NA) | Exactamente 99, 100 y 101 partidas válidas (umbral de Mejor KDA y Perseverancia) |
| Hierro Nocturno (BR, Oro III) | Partidas cerca de medianoche, 8 remakes, partidas 0/0/0, partidas de los días 10–12 recuperadas tarde (el día 13) |
| Bronce Tenaz (BR) | Más de 300 partidas |
| Plata Sin Semana (EUW) | Más de 100 partidas pero < 5 en los últimos 7 días → no elegible para Perseverancia |
| Suspendido Temporal (LAN) | Suspendido; sin partidas los días 20–21 |
| Descalificado (NA) | Mejor KDA y racha de 15, pero excluido de las categorías con premio |
| Retirada Temprana (KR) | Retirada (`RETIRADO` + estado `withdrawn`) con 6 partidas |
| Retirado Tardío (EUW) | Retirado tras el día 22 |
| Recién Llegado (LAS) | 0 partidas, sin clasificar |

También: 72 campeones, 6 servidores, rangos que parten en Hierro IV y llegan entre Oro III y Maestro 300 LP que suben y bajan, días con 0, 1,
2, 3 y más partidas, días sin snapshots (días 9 y 10) aunque haya partidas, duelos entre participantes.

## 3. Panel de simulación

Clic en **MODO SIMULACIÓN** para abrirlo/minimizarlo (se recuerda). El estado vive en el servidor de
simulación: se conserva al navegar y al recargar, y se pierde al detener `pnpm dev:mock`.

| Sección | Qué hace |
|---|---|
| **Evento y fecha** | Próximamente / En curso / Finalizado; ir a un día y hora del torneo; fecha y hora exactas (hora de Chile); detener o no el reloj |
| **Escenarios rápidos** | Próximamente, Inicio, Mitad, Última semana, Último día, Finalizado, Empate en El Constante, Empate en Mejor KDA, Empate en Mejor Racha, Perseverancia: no elegibles, Sin información, Errores de API |
| **Twitch (sin recargar)** | 0, 1, 2, 3 o 6 streams; error de Twitch; carga lenta (8 s); finalizar el stream que se está viendo |
| **Pozo de premios** | Según pagos registrados, pozo estimado, cantidad fija de pagos, participantes insuficientes |
| **Administración simulada** | Activar/desactivar participante, estado (activo, retirado, suspendido, descalificado), derecho a premios, pago confirmado, sanciones, **sorteo de El Constante** (lógica real `runConstantDraw`) |
| **Restablecer simulación** | Descarta todo lo anterior y vuelve a leer `mocks/data` |

Los cambios de fecha, escenario y administración recargan la página para que todas las vistas usen el
nuevo estado. Los de Twitch se aplican sin recargar (React Query vuelve a consultar, como en producción).

### Fecha simulada

La fecha simulada reemplaza al reloj en el **servidor** (rutas de la API) y en el **navegador**
(cuenta regresiva, "hace X minutos", gráficos). Afecta a la vez a: estado del torneo y cuenta
regresiva, partidas visibles (nunca futuras ni aún no ingeridas), estadísticas acumuladas, rankings
y rango en vivo, gráficos, calendario de constancia, elegibilidad, actividad de los últimos 7 días y
resultados finales. Con el reloj "en marcha" la fecha avanza en tiempo real desde el instante elegido.

## 4. Cómo probar cada premio

| Premio | Pasos |
|---|---|
| Campeón general | *Finalizado* → Desafíos/Ranking: primero Aurora Boreal |
| Especialista | *Finalizado* → Aurora Boreal (Ahri). Dúo Sur A/B: mismas victorias con su principal, decide el desempate |
| Mejor KDA | *Finalizado*: Kraken Azul 1.º, Umbral 101 aparece, Umbral 99/100 "no cumplen las 101". *Empate en Mejor KDA*: posición 1 compartida |
| Mejor Racha | *Finalizado*: Racha Dorada 14. *Empate en Mejor Racha*: posición 1 compartida. Descalificado (15) no aparece |
| Perseverancia | *Último día*: Plata Sin Semana no cumple los 7 días. *Perseverancia: no elegibles*: estado "insuficiente". *Finalizado*: ganador definitivo |
| El Constante | *Empate en El Constante* → aviso de empate → Administración → **Sortear El Constante** → aparece el sorteo registrado (repetir requiere Restablecer) |
| Pozo | Pozo de premios → "Congelar pozo" (desde el inicio). Sin congelar, retirar a un participante baja el pozo; congelado, no cambia |
| Trabajos programados (ciclo 7) | Ejecutar ingesta/snapshot con la lógica real, fallas de Riot (5xx, 429, 401), deadline simulado, lease ocupado/expirado; "Línea base" para resolver y aprobar. Escenario "Inicio: línea base" |

## 5. Streams

El reproductor de Twitch se sustituye por un **reproductor local de prueba** (`/api/mock/player`):
animación generada localmente con el nombre del canal ficticio, 16:9, silenciado. Se prueban la
selección, el cambio sin recarga, la tarjeta lateral, el estado vacío (TV durmiendo), el error, la
carga y el fin de un stream. **No sustituye** la revisión manual del reproductor oficial de Twitch,
que solo puede comprobarse con `pnpm dev` y credenciales reales. Fuera del modo simulación la
integración con Twitch no cambia.

## 6. Importador CSV

En `/admin/importar-participantes` usa la clave inerte `simulacion-local-clave-de-prueba-inerte`.
Los Riot ID con etiqueta `SIM` "existen" en Riot simulado; los demás responden "no encontrado". Las
inserciones van a la memoria de la simulación (Restablecer las descarta).

## 7. Aislamiento (RF-88)

| Mecanismo | Dónde |
|---|---|
| Solo se activa con `SOLOGAE_MOCK=1` **y** `next dev` (NODE_ENV=development) **y** fuera de Vercel. Nunca por URL, cabeceras ni cookies | `src/mock/guard.ts` |
| `pnpm dev:mock` lee solo los **nombres** de las variables de `.env*` y las define vacías; asigna valores inertes a base de datos (host `.invalid`), Riot, Twitch y secretos. No modifica ningún `.env*` | `scripts/dev-mock.mjs` |
| Base de datos sustituida por un emulador en memoria (consultas conocidas; una desconocida o una escritura real fallan) | `src/mock/server/sql.ts`, `src/lib/db.ts` |
| `fetch` del servidor: Riot y Twitch se responden localmente; cualquier otro host (incluido `*.neon.tech`) se bloquea | `src/mock/server/fetchInterceptor.ts`, `instrumentation.ts` |
| Procesos reales deshabilitados (403): `/api/setup`, `/api/snapshot`, `/api/ingest-matches`, `/api/match-debug`. Sin caché de Next ni de navegador | `middleware.ts`, `next.config.ts` |
| `/api/mock/*` responde 404 fuera del modo simulación | `middleware.ts`, `app/api/mock/[...path]/route.ts` |
| El panel, el reloj simulado y el reproductor local no llegan al bundle de producción (condiciones literales que el compilador elimina). Los JSON se leen del disco en el servidor, nunca se empaquetan ni se sirven | `pnpm mock:check-bundle` |
| Las operaciones administrativas modifican copias en memoria; los JSON originales nunca se escriben | `src/mock/server/store.ts` |

Pruebas: `src/mock/guard.test.ts`, `src/mock/server/mockRoutes.test.ts`, `scripts/dev-mock.test.ts`,
`tests/e2e/req-rf88-aislamiento-simulacion.spec.ts` (sin el modo: 404 aunque se intente por URL/cookie),
`tests/e2e-mock/req-rf88-aislamiento.spec.ts`, y `pnpm build:isolated && pnpm mock:check-bundle`
(también con `SOLOGAE_MOCK=1 NEXT_PUBLIC_SOLOGAE_MOCK=1` definidos durante el build).

## 8. Pruebas del modo simulación

```bash
pnpm test                    # incluye generador, guardia, rutas reales sobre la simulación
pnpm test:e2e:mock           # Playwright headless, 1 worker, escritorio + móvil (levanta su propio dev:mock en el puerto 3111)
pnpm build:isolated && pnpm mock:check-bundle
```

Capturas: `evidencias/capturas/RF-89/{desktop,mobile}/`. Reporte: `evidencias/playwright-report-mock/index.html`.

## 9. Limitaciones

- El reloj del navegador sigue avanzando aunque el reloj simulado del servidor esté detenido (los
  datos sí quedan congelados; solo cambian textos relativos como "hace X minutos").
- El reproductor es una animación local, no video. La revisión del reproductor oficial de Twitch sigue siendo manual.
- Las imágenes de campeones e ítems se cargan de Data Dragon (CDN público, sin credenciales) en el
  navegador; sin conexión a internet se ven los marcadores de reemplazo. En el servidor Data Dragon está bloqueado.
- "Partidas en vivo" (espectador) siempre está vacío: no se simulan partidas en curso.
- La ingesta y el snapshot reales no se ejecutan; las partidas "aparecen" según su hora de ingesta simulada.
- El estado del panel se pierde al detener `pnpm dev:mock`.
- Las sanciones simuladas se registran pero, como en la aplicación real, no hay una vista pública de sanciones.

## Sincronización por participante (RF-75)

Estados derivados de la fecha simulada (sin cambiar semilla ni JSON; `src/mock/server/syncStates.ts`).
La ingesta simulada "corre" a diario a las 09:00 UTC, como el cron real.

| Participante | Estado |
|---|---|
| Hierro Nocturno | Días 10–12 del torneo: partidas pendientes (`detail_pending`), desactualizado. |
| Umbral 100 | Desde el día 25 (p. ej. escenario *Última semana*): Riot no entrega su lista (`list_failed`), desactualizado. |
| Recién Llegado | Cuenta no identificada (`puuid_unresolved`); nunca sincronizó. |
| Resto | Sincronizados en la última ejecución. |

Se ven en el perfil, en "Evolución del rendimiento" (`data-testid="sync-status"`).
El último éxito nunca es anterior a la última partida ya guardada.

## Modo DEMO (RF-101)

Para una demostración desplegada (build de producción, sin panel, solo lectura, Twitch real solo para
flyypy) ver `docs/MODO_DEMO.md`. Reutiliza los mismos datos y el mismo emulador.
