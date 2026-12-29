# Informe de ejecución — SoloGae

Registro de cada requerimiento ejecutado y del informe final de cada ciclo. Las entradas nuevas se agregan al final.

---

## INFRA-000 — Preparación del entorno de ejecución autónoma

- **Fecha:** 2026-12-06
- **Rama:** `feature/automated-development-workflow` (sin commits)
- **Estado:** COMPLETADO

### Archivos creados / modificados

| Archivo | Acción |
|---|---|
| `CLAUDE.md` | Creado: flujo autónomo, decisiones, restricciones. Remite a `.claude/agents/sologae-dev.md` (reutilizado, sin cambios). |
| `docs/TAREAS_PENDIENTES.md` | Creado: cola con estados y plantilla de requerimiento. |
| `docs/REGLAS_DESARROLLO.md` | Creado: reglas, aislamiento, corrección automática, criterio de bloqueo, definición de terminado. |
| `docs/INFORME_EJECUCION.md` | Creado: este informe + plantillas. |
| `playwright.config.ts` | Creado: Chromium headless, 1 worker, `desktop` 1440×900 y `mobile` Pixel 7, `next dev` en 127.0.0.1:3100, capturas siempre, traza en fallos, reportes list/HTML/JSON en `evidencias/`. |
| `tests/e2e/global-setup.ts` | Creado: guardas de aislamiento (aborta si el servidor no está aislado). |
| `tests/e2e/fixtures/test.ts` | Creado: fixture con mocks de `/api/*`, bloqueo de tráfico externo, registro de errores, `evidence()`, `mockApi()`. |
| `tests/e2e/fixtures/mock-data.ts` | Creado: datos ficticios tipados con `src/types`. |
| `tests/e2e/infra/smoke.spec.ts` | Creado: pruebas de humo de la infraestructura. |
| `evidencias/README.md` | Creado. |
| `package.json` | Scripts añadidos: `typecheck`, `lint:e2e`, `test:e2e`, `test:e2e:desktop`, `test:e2e:mobile`, `validate`. Scripts existentes sin cambios. `@playwright/test` ya estaba agregado previamente con pnpm. |
| `.gitignore` | Añadidos artefactos de Playwright y `evidencias/*` (salvo README). |

No se modificó código de la aplicación (`app/`, `src/`, `middleware.ts`, `next.config.ts`), ni `.claude/`, ni `.env*`.

### Aislamiento

- Estrategia: **mocks**. El navegador recibe respuestas mock para todas las rutas `/api/*`; el tráfico externo se bloquea salvo CDNs públicos de imágenes/fuentes (GET sin credenciales).
- El servidor de pruebas recibe `DATABASE_URL` hacia `sologae-e2e-blocked.invalid` y claves Riot/Twitch/secretos ficticios, que prevalecen sobre `.env.local`.
- Verificado en ejecución: una llamada directa a `GET /api/leaderboard` respondió ≥500 y el log del servidor muestra `getaddrinfo ENOTFOUND api.invalid` → el servidor no puede alcanzar Neon de producción.
- No se ejecutaron migraciones ni se llamó a `/api/setup`.
- Pruebas `@db`: **BLOQUEADAS por diseño** hasta que exista una base exclusiva de pruebas (`E2E_DATABASE_URL`). Se omiten automáticamente.

### Validaciones

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | ✅ 0 errores |
| `pnpm lint` | ✅ sin warnings ni errores |
| `pnpm lint:e2e` | ✅ sin warnings ni errores |
| `pnpm test` (Vitest) | ✅ 38 archivos, 168 tests |
| `pnpm build` (con variables inertes) | ✅ compilación correcta |
| `pnpm test:e2e` | ✅ 10 pasadas, 4 omitidas, 0 fallidas (≈20 s) |

Pruebas omitidas (intencional): 2 de aislamiento solo corren en `desktop`; 2 plantillas `@db` sin `E2E_DATABASE_URL`.

### Evidencias

`evidencias/capturas/infra/{desktop,mobile}/` → `inicio.png`, `ranking.png`, `stats.png`, `ranking-error-api.png`. Reporte: `evidencias/playwright-report/index.html`.

### Correcciones automáticas aplicadas durante la preparación

1. TS2339/TS2352 en el fixture al tipar mocks de error → reemplazado por un type guard `isErrorMock`.
2. Falso positivo `react-hooks/rules-of-hooks` por el parámetro `use` de los fixtures → renombrado a `provide`.

### Observaciones (no corregidas: fuera de alcance)

- `next lint` está deprecado en Next.js 15 y desaparecerá en Next 16; ESLint 9 directo no funciona porque el proyecto usa `.eslintrc.json`.
- En capturas mobile de página completa, la barra de navegación fija aparece a mitad de la imagen (artefacto de `fullPage`, no un bug).
- El indicador de desarrollo de Next.js ("N") aparece en las capturas porque el servidor E2E corre en modo dev.
- First Load JS de `/ranking` (126 kB) y `/` (121 kB) supera el objetivo de ~115 kB de la guía del proyecto (preexistente).
- El encabezado de `/ranking` muestra "SOLOGAE 2" fijo aunque `NEXT_PUBLIC_EVENT_NAME` sea otro (preexistente, posible texto hardcodeado).

### Intervención manual requerida

1. **Base de datos de pruebas (opcional):** para pruebas `@db`, crear una rama/base Neon exclusiva y exportar `E2E_DATABASE_URL` en el shell antes de `pnpm test:e2e`. Nunca usar la URL de producción.
2. **Permisos de Claude Code:** no se modificaron. Para ejecutar la cola sin interrupciones, el usuario puede autorizar por su cuenta `pnpm typecheck|lint|lint:e2e|test|build|test:e2e|exec playwright` (p. ej. con `/permissions` o `/fewer-permission-prompts`).
3. **No ejecutar `pnpm dev` mientras corre la suite E2E** (ambos usan `.next/`).
4. Commit/push de esta infraestructura: pendiente de decisión del usuario.

---

## Plantilla — entrada por requerimiento

```markdown
## REQ-NNN — <título>

- **Fecha:** AAAA-MM-DD
- **Estado:** COMPLETADO | BLOQUEADO | BLOQUEADO (dependencia) | FALLIDO
- **Intentos de corrección:** 0–3

### Cambios
| Archivo | Acción / motivo |
|---|---|

### Decisiones tomadas
- ...

### Validaciones
| Comando | Resultado |
|---|---|
| pnpm typecheck | |
| pnpm lint / lint:e2e | |
| pnpm test | |
| pnpm build | (si aplica) |
| playwright tests/e2e/req-NNN-*.spec.ts | N pasadas / N fallidas |

### Evidencias
- evidencias/capturas/REQ-NNN/desktop/...
- evidencias/capturas/REQ-NNN/mobile/...

### Errores encontrados y corrección
- ...

### Bloqueo (si aplica)
- Causa / qué se intentó / intervención manual que lo desbloquea.
```

## Plantilla — informe final del ciclo

```markdown
## Informe final — ciclo AAAA-MM-DD

| ID | Título | Estado | Intentos | Evidencias |
|---|---|---|---|---|

- **Validación completa (`pnpm validate`):** resultado
- **Archivos modificados en total:** lista (`git status --short`)
- **Bloqueos y acciones manuales pendientes:** lista
- **Riesgos o deuda detectada fuera de alcance:** lista
```

---

# Ciclo 2026-12-06 — SoloGae 2 (23 requerimientos)

Rama `feature/automated-development-workflow`, base `6b40a73`. **Sin commits, push, merge ni PR.** Sin migraciones, sin acceso a la base de producción, sin cambios en `.env*` ni en `.claude/`. Todas las pruebas usaron el entorno aislado (BD `.invalid`, claves ficticias, mocks de `/api/*`).

## Resumen ejecutivo

| Estado | Cantidad | Requerimientos |
|---|---|---|
| COMPLETADO | 16 | RF-09, RF-02, RF-03, RF-04, RF-58, RF-59, RF-11, RF-15, RF-16, RF-17, RF-19, RF-25, RF-29, RF-28, RF-55, RF-56 |
| COMPLETADO con hallazgo abierto | 1 | RF-57 (vulnerabilidad Crítica en `next`, requiere decisión) |
| PARCIALMENTE COMPLETADO | 3 | RF-13 (mínimo/desempate sin definir), RF-51 y RF-52 (meta de tamaño no alcanzada) |
| YA IMPLEMENTADO Y VALIDADO | 3 | RF-12, RF-14, RF-27 |
| BLOQUEADO | 0 | — |
| PENDIENTE DE DEFINICIÓN (sub-puntos) | 4 | Criterio Especialista; mínimo y desempate de Mejor KDA; desempate de Mejor racha; hora exacta y fin inclusivo de SoloGae 2 |

## Detalle por requerimiento

### RF-09 — Parametrización del evento · COMPLETADO
- `src/constants/edition.ts`: edición 2, inscripción $15.000, fechas anunciadas (pagos 10-ene, 15-ene → 15-feb-2027), `formatClp`, valores opcionales por env (`NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`, `NEXT_PUBLIC_PRIZE_KDA_MIN_GAMES`).
- Encabezado de `/ranking` y `/stats` toma el nombre de `getEventConfig()` (ya no "SOLOGAE 2" fijo). El pozo de Inicio ya no usa $10.000.
- `docs/CONFIGURAR_EDICION.md`: procedimiento y opciones de `NEXT_PUBLIC_EVENT_END` según si el 15-feb se incluye. **No se cambiaron las variables reales** (el periodo de pruebas de nov-2026 sigue vigente).
- Pendiente de definición: hora de inicio/cierre y si el 15-feb está incluido.

### RF-02 — Participantes multirregión · COMPLETADO
- `src/constants/regions.ts` (+ tests): plataformas, ruteo regional de match-v5 (incluye `sea`), account-v1 (nunca `sea`), host de detalle derivado del prefijo del `matchId`, alias (LAS, EUW…).
- LA2/AMERICAS fijos reemplazados en `RiotServerService`, leaderboard, active-game, live-games, player, match-debug, prediction, tournament-stats, snapshot, riot y la ingesta (`runIngestion` + 2 tests multirregión).
- Lectura tolerante a la columna ausente: `to_jsonb(...) ->> 'region'` con valor por defecto LA2 → el sitio funciona antes y después de la migración.
- Esquema: `scripts/sql/2026-12-rf02-participants-region.sql` (**propuesta, NO ejecutada**) y la misma sentencia idempotente en `/api/setup` (no se llamó).

### RF-03 — Ranking unificado · COMPLETADO
- `src/utils/rankingPositions.ts` (+ tests): la posición global se calcula una vez y no cambia con filtros ni orden. Empates comparten posición.
- Filtro de región dinámico (`Filtrar por región`, parámetro `?region=`), chip de región por fila, enlace OP.GG por región (`buildOpggUrl`, + test), fila "Región" en el perfil.

### RF-04 — Importador CSV · COMPLETADO
- `/admin/importar-participantes` (noindex) + `POST /api/admin/participants/import` con `Authorization: Bearer SNAPSHOT_SECRET`, vista previa → confirmación con `importId` SHA-256, `ON CONFLICT DO NOTHING`, límite de filas/bytes, 409 si falta la columna `region`.
- `src/lib/participantImport.ts` (39 tests), ruta (17 tests), componente (tests), plantilla `public/plantillas/participantes.csv`, guía `docs/IMPORTACION_CSV.md`. El middleware aplica el límite de administración a `/api/admin/*`.
- La confirmación real requiere aplicar antes la migración de RF-02.

### RF-58 — Histórico reconstruido desde partidas · COMPLETADO
- Causa raíz del caso reportado: la tendencia del perfil dependía solo de `rank_snapshots` (1 por día). Con un único snapshot mostraba "solo línea base" aunque hubiera partidas de varios días.
- `src/lib/history/performanceSeries.ts` (14 tests: escenario de 5 días, duplicados, desorden, medianoche, días de 23/25 h por horario de verano de Chile, 3000 partidas, tope de buckets).
- `GET /api/player/history` (4 tests): partidas del torneo + snapshots, validación de Riot ID, 404 si no está inscrito, sin llamadas a Riot.
- Limitación documentada en la UI: el LP histórico no se puede reconstruir (Riot no lo entrega por partida). "Tendencia de rendimiento" pasa a llamarse "Evolución de rango".

### RF-59 — Gráficos por hora/día · COMPLETADO
- `PerformanceHistory` (Recharts con carga diferida): periodos 24 h / 7 días / 30 días / Torneo / Fecha; granularidad Por hora / Por día; métricas Partidas, Win rate, KDA y Racha (acumulados); distingue "sin partidas" de "sin información".
- Todo en America/Santiago. `StatsPage` ahora formatea fechas en la zona del torneo (antes usaba la del navegador).

### RF-11 / RF-16 — Categorías de premios · COMPLETADO
- `src/constants/prizes.ts`: Campeón general (50 %), Mejor racha, Especialista (*criterio por confirmar*), Mejor KDA y dos categorías *por anunciar* (una inscripción c/u).

### RF-12 / RF-14 · YA IMPLEMENTADO Y VALIDADO
- No existían como premios en el código. La E2E verifica que no aparezcan "Mayor progresión" ni "5v5". La sección Torneos (`/live`) sigue oculta (no se reactivó).

### RF-13 — Mejor KDA · PARCIALMENTE COMPLETADO
- `src/utils/kda.ts`: (K+A)/máx(1,M) sobre totales. Se documentaron las 3 definiciones previas inconsistentes; las pantallas existentes no se cambiaron.
- Clasificación en `src/lib/challenges.ts` y `/api/challenges` (+ tests).
- Mínimo de partidas configurable (`NEXT_PUBLIC_PRIZE_KDA_MIN_GAMES`, sin valor oficial). Desempate pendiente: los empates se muestran compartidos.

### RF-15 — Pozo dinámico · COMPLETADO
- `src/utils/prizePool.ts`: montos enteros en CLP, redondeo determinista (floor; el sobrante va en orden racha → especialista → KDA), aviso si el pozo no alcanza, pozo *estimado* (participantes activos) o *confirmado* (pagos configurados). Tests con todos los ejemplos de la tabla del requerimiento.

### RF-17 — Progreso por categoría · COMPLETADO
- `PlayerChallengeProgress` en el perfil: posición, valor y distancia al líder en cada categoría.

### RF-19 — Página de desafíos · COMPLETADO
- `/stats` → "Desafíos y estadísticas": distribución del pozo, tableros por categoría (con estados de carga, error y sin datos) y luego las estadísticas existentes, sin cambios.

### RF-25 / RF-29 — Textos y referencias obsoletas · COMPLETADO
- "Subidones/Bajones" → "Mayores subidas/bajadas", hints más claros en Estadísticas, tarjeta de Inicio "Premios, clasificaciones y estadísticas".
- `/live` (oculta) ya no menciona "LAS" como único servidor.
- El reglamento conserva "SOLOGAE 2" literal: es contenido normativo de la edición, no se parametrizó.

### RF-27 — Páginas legales · YA IMPLEMENTADO Y VALIDADO
- Reglamento, Términos y Privacidad ya usan el componente común `LegalPage` (mismo banner, ancho y tipografía). No hubo cambios, por lo que no hay captura "antes/después" distinta. Se agregaron capturas en las 6 resoluciones (`evidencias/capturas/RF-28/*/{reglamento,terminos,privacidad}.png`).

### RF-28 — Revisión responsive · COMPLETADO
- `tests/e2e/req-rf28-responsive.spec.ts`: 9 páginas × 6 resoluciones (1920×1080, 1440×900, 1280×720, 768×1024, 390×844, 360×800). Verifica que no haya desbordamiento horizontal (excepto contenedores con scroll propio) ni errores de página. Resultado: 6/6 OK. No hay `overflow-x: hidden` global que oculte problemas.
- Ajuste: en el tablero Campeón general se acortó la etiqueta (LP a la derecha, rango y distancia debajo) porque se truncaba en tarjetas angostas.

### RF-51 / RF-52 — Rendimiento · PARCIALMENTE COMPLETADO
First Load JS según `next build` (mismo entorno inerte):

| Ruta | Línea base | Tras nuevas funciones | Final | Meta |
|---|---|---|---|---|
| `/` | 121 kB | 123 kB | 124 kB | ~115 kB |
| `/ranking` | 126 kB | 127 kB | 127 kB (página 12,1 → 7,6 kB) | 126 kB |
| `/stats` | 110 kB | 126 kB | 126 kB | — |
| `/player/[riotId]` | 121 kB | 133 kB | **123 kB** | — |
| Compartido | 103 kB | 103 kB | 104 kB | — |

- Acciones: secciones ocultas de Inicio movidas a `HomeHiddenSections` con carga diferida; `RowDetail` del ranking diferido; `PerformanceHistory` y `PlayerChallengeProgress` del perfil diferidos; gráfico Recharts ya diferido.
- No se alcanzó la meta de Inicio: 104 kB son compartidos (React, Next, React Query) y el pozo dinámico (RF-15) agrega código a la página. Para llegar a ~115 kB habría que rediseñar la hidratación (convertir Inicio a componentes de servidor), lo que excede el alcance permitido.

### RF-55 — Pruebas integrales · COMPLETADO
Ver "Validaciones generales".

### RF-56 — Evidencias visuales · COMPLETADO
- `evidencias/capturas/<REQ>/<proyecto|resolución>/`: RF-03, RF-04, RF-09, RF-19, RF-58, RF-28 (6 resoluciones × 9 páginas, incluidos footer y páginas legales). El fixture ahora agrupa por `RF-NN` cuando el título dice `REQ-RF-NN`.

### RF-57 — Auditoría final · COMPLETADO (hallazgo abierto)

| Severidad | Hallazgo | Acción |
|---|---|---|
| **Crítico** | `pnpm audit --prod`: `next` 15.x ≤ 15.5.28 tiene RCE sin autenticación en la optimización de imágenes con SVG (GHSA, parche ≥ 15.5.29) y otros 6 avisos (DoS en Server Actions, cache poisoning, etc.). | **No corregido**: cambiar dependencias está restringido. Recomendado: `pnpm up next@^15.5.29` + validación completa. |
| Alto | `postcss`, `source-map-js` y `sharp` (transitivas de build/imagen): lectura de archivos vía source maps, DoS, CVE en librsvg. | Se resuelven en gran parte al actualizar `next`. Revisar tras la actualización. |
| Medio | Middleware: `startsWith("/api/snapshot")` también capturaba la ruta pública `/api/snapshots` y la limitaba a 5 req/min. | **Corregido**, comparación por segmento + `middleware.test.ts`. |
| Medio | El límite de tasa es en memoria por instancia (en Vercel no es global). | Informativo; requiere almacenamiento compartido si se necesita un límite estricto. |
| Bajo | `lastSyncMs` del historial se aproxima con `MAX(created_at)` / fin de la última partida. | Recomendado: tabla `ingest_runs` en un ciclo futuro. |
| Informativo | Sin `dangerouslySetInnerHTML` ni `eval`. Los secretos solo se leen en rutas de servidor. Las rutas nuevas devuelven errores genéricos y no exponen detalles de la BD. | — |
| Informativo (Riot) | Sin llamadas nuevas a Riot en `/api/challenges` ni `/api/player/history` (solo BD). Ruteo regional correcto (account-v1 sin `sea`). El aviso legal de Riot sigue en el footer. El importador no consulta Riot de forma masiva. | — |

## Validaciones generales (comparación con línea base)

| Validación | Línea base | Final |
|---|---|---|
| TypeScript (`pnpm typecheck`) | 0 errores | 0 errores |
| ESLint app + src | 0 | 0 |
| ESLint E2E | 0 | 0 |
| Unitarias (Vitest) | 168 en 38 archivos | **291 en 50 archivos**, todas pasan |
| Build (entorno inerte) | OK | OK |
| E2E (`pnpm test:e2e`) | 10 pasan + 4 omitidas | **36 pasan + 12 omitidas**, 0 fallos |

Las omisiones son intencionales: las pruebas `@db` (sin base de pruebas), la matriz responsive que corre solo en el proyecto desktop y pruebas exclusivas de un proyecto.

## Errores encontrados y corregidos durante el ciclo
- Las pruebas de regiones no importaban los globals de Vitest (fallaba tsc). Corregido.
- Alias `FROM participants p` rompía el test del leaderboard → `to_jsonb(participants)`.
- Tipos de Tooltip de Recharts → tipo propio.
- `beforeEach(() => mock.mockReset())` devolvía el mock y Vitest lo ejecutaba como limpieza → cuerpo con llaves.
- E2E del perfil: pluralización ("1 día"); la fecha por defecto usaba la última partida del arreglo en lugar de la más reciente → máximo por timestamp; mock de un solo snapshot para el escenario reportado.

## Checklist de revisión manual
- [ ] Revisar las capturas en `evidencias/capturas/` (en especial `/stats` y el perfil en 360 px).
- [ ] Decidir la actualización de `next` (Crítico) y luego ejecutar `pnpm validate`.
- [ ] Confirmar: criterio Especialista, mínimo/desempate de Mejor KDA, desempate de racha, hora y fin inclusivo de SoloGae 2, nombres de las 2 categorías por anunciar.
- [ ] Aplicar en Neon (manual, con respaldo) `scripts/sql/2026-12-rf02-participants-region.sql` antes de usar el importador o registrar participantes fuera de LAS.
- [ ] Configurar en Vercel `NEXT_PUBLIC_EVENT_*` (y opcionalmente `NEXT_PUBLIC_PRIZE_*`) según `docs/CONFIGURAR_EDICION.md`.
- [ ] Probar el importador contra una base de pruebas, no de producción.

## Estado de Git
- Rama: `feature/automated-development-workflow`. Último commit: `6b40a73` (sin commits nuevos en este ciclo).
- `git diff --stat`: 32 archivos versionados modificados (+564 / −235, incluidos los docs) y 35 rutas nuevas sin seguimiento (componentes, rutas API, libs, tests, docs, SQL propuesto, plantilla CSV).
- No se hizo commit, push, merge, PR ni despliegue.

---

# Ciclo 2 — SoloGae 2 (15 requerimientos, iniciado 2026-12-06)

Rama `feature/automated-development-workflow`, sobre los cambios sin commit del ciclo 1 (conservados). Sin commits, push, merge, PR ni despliegues. Las entradas se agregan a medida que se cierra cada requerimiento.

## RF-64 — Revisión del código y pruebas reales en Neon testing

### Verificación del aislamiento (antes de cualquier conexión de escritura)
| Comprobación | Resultado |
|---|---|
| `E2E_DATABASE_URL` presente y con formato `postgresql://` válido | ✅ (valor nunca impreso) |
| Endpoint Neon de testing vs producción, **normalizado** (sin `-pooler`, también `options=endpoint=`) | ✅ distintos (`ep-…-ln6j` vs `ep-…-9ajc`, solo últimos 4 caracteres) |
| Comparación local, sin conectarse a producción (DATABASE_URL de `.env.local` leída solo para comparar, nunca impresa) | ✅ |
| `neon.endpoint_id` informado por el compute = endpoint del host (el pooler no redirige a otro compute) | ✅ |
| `neon.branch_id` del compute | `br-…-1b8b` (modo `primary`) |
| Copia solo de esquema: tablas `participants`, `rank_snapshots`, `match_participants` con **0 filas** | ✅ coherente con la rama `testing` sin datos |
| Guardas de `tests/e2e/global-setup.ts` | Conservadas sin cambios |

**Método:** `tests/db/neonTarget.ts` (funciones puras + tests) y `scripts/testing-db/connection.mjs` (verificación local + confirmación en el servidor; falla cerrado). `pnpm db:verify` repite la verificación. Nota: el *nombre* de la rama (`testing`) no es consultable por SQL sin la API de Neon (no hay `NEON_API_KEY`); la identificación se basa en endpoint/rama distintos de producción + base vacía de copia de esquema. Se considera verificación suficiente e inequívoca respecto de producción.

### Migraciones (solo en testing, idempotentes: se ejecutaron 2 veces sin cambios)
| Script | Contenido | Revisión |
|---|---|---|
| `scripts/sql/2026-12-rf02-participants-region.sql` | `region TEXT NOT NULL DEFAULT 'LA2'` + `CHECK participants_region_chk` (igual a `PLATFORM_IDS`), creado `NOT VALID` y luego validado | Idempotente, no destructiva; DEFAULT constante = solo metadatos en PG ≥ 11; existentes quedan en LAS. Incluye validación y reversión. |
| `scripts/sql/2026-12-rf71-participant-status.sql` | `competition_status`, `prize_eligible`, `status_updated_at`, tablas `participant_sanctions` (privada) y `prize_draws` | Ver RF-71. |
| `scripts/sql/2026-12-rf64-indexes.sql` | Índice `(participant_id, game_start_timestamp)` y UNIQUE `(LOWER(game_name), LOWER(tag_line))` | Hallazgos de la auditoría. Antes de producción: consulta de duplicados incluida. |

Aplicación: `pnpm db:migrate:testing` (aborta si el destino no se verifica).

### Infraestructura de pruebas reales
- `pnpm test:db` → `vitest.db.config.mts`, archivos `tests/db/**/*.db.test.ts` (excluidos de `pnpm test`). `tests/db/setup.ts` verifica el destino antes de redirigir `DATABASE_URL`; sin `E2E_DATABASE_URL` se omiten.
- Datos ficticios identificados por ejecución: `game_name = zzt<runId><n>`, `tag_line = TST`, `matchId = TST1_…`, alias `[test] …`. La limpieza (`cleanupTestData`) borra solo esos patrones; nunca limpiezas generales.
- El tráfico externo (Riot/Twitch) se bloquea en las pruebas `@db`; solo pasa el driver HTTP de Neon.
- Pruebas reales: `tests/db/import.db.test.ts` (4) y `tests/db/tournament.db.test.ts` (7) → **11/11 aprobadas** contra la rama `testing`. Detalle y procedimiento en `docs/PRUEBAS_BD_TESTING.md`.
- `pnpm db:check-leftovers` (solo lectura) tras la última ejecución: **0 participantes, 0 partidas y 0 sorteos ficticios** remanentes.
- Revisión del ciclo 1 (subagente auditor de solo lectura, 20 hallazgos): ver "Hallazgos de la auditoría" en el informe final.

**Estado: COMPLETADO.**

## RF-60 — Actualización de seguridad de Next.js y dependencias · COMPLETADO
- `next` 15.5.26 → **15.5.29** (misma rama 15.x; no se migró a Next 16) y `eslint-config-next` 15.5.29; `vitest` / `@vitest/coverage-v8` 4.1.12.
- Overrides justificados en `pnpm-workspace.yaml`: `next>postcss ^8.5.23` y `vite ^8.3.3` (resuelto 8.4.1). Sin `--force`.
- `pnpm audit --prod`: **13 → 0** vulnerabilidades (antes 1 crítica, 5 altas, 7 moderadas).
- `pnpm audit` completo: 21 → **2 moderadas** (`minimatch`, solo desarrollo, requiere un salto de versión mayor de la herramienta que lo incluye: documentado, no se forzó).
- Build, typecheck, lint, unitarias y E2E en verde tras la actualización.

## RF-62 — Seguridad del importador CSV · COMPLETADO
- Clave exclusiva `ADMIN_IMPORT_SECRET` (servidor): se rechaza si falta, si mide < 32 caracteres o si es igual a `SNAPSHOT_SECRET`/`CRON_SECRET` (importación deshabilitada → 401).
- Comparación en tiempo constante (sha256 + `timingSafeEqual`), sin cortocircuito entre secretos.
- Inserción con `ON CONFLICT DO NOTHING`, concurrencia limitada (4) e invalidación de caché tras importar.
- Índice único sin mayúsculas en Riot ID (migración RF-64) como garantía en la base.
- UI: etiqueta "Clave de importación", ayuda accesible (`aria-describedby`), la clave se borra tras importar.
- Pruebas: unitarias (`adminAuth`, ruta, componente), E2E `req-rf04-importador` y **4 pruebas reales en testing** (401, CSV inválido, multirregión, duplicados/idempotencia, índice único, `CHECK` de región).

## RF-61 — Unificación del cálculo de KDA · COMPLETADO
- Definición única en `src/utils/kda.ts`: `calcKda = (K + A) / máx(1, D)` sobre **totales**; `compareKdaTotals` compara sin redondeo (multiplicación cruzada).
- Reemplazadas las fórmulas duplicadas: `/api/participants/detail` (antes cociente de promedios: con 0 muertes devolvía K+A promedio), `/api/stats/tops`, `RowDetail`, `PlayerProfile` (KDA del resumen = acumulado de las partidas mostradas), `PerformanceHistory`.
- El detalle del ranking ahora rotula "Promedio por partida · KDA acumulado".
- Pruebas: `kda.test.ts`, `route.test.ts` de detalle (caso 0 muertes) y `route.kda.test.ts` de tops.

## RF-63 — Validación del histórico de rendimiento · COMPLETADO
- `/api/player/history` devuelve la duración; el histórico excluye remakes (< 5 min) igual que los premios.
- Escenario obligatorio de 5 días (`src/lib/history/historyConsistency.test.ts`): snapshot el día 1, sin snapshots días 2–4, sincronización tardía el día 5 con partidas desordenadas y duplicadas; partidas a las 23:58 y 00:03 en su día real; días sin información vs sin partidas; repetir la sincronización no cambia el resultado; **histórico = estadísticas de desafíos** (partidas, victorias, KDA, rachas, partidas perfectas).
- No se inventa LP: el gráfico de rango solo usa snapshots reales y lo indica.
- E2E `req-rf63-historial-cinco-dias.spec.ts`: gráfico diario y horario (25-nov), calendario de constancia. Evidencias en `evidencias/capturas/RF-63/`.
- Corregido hallazgo #7 de la auditoría (dependencias de `useMemo` con objetos `Date` nuevos en cada render).

## RF-66 — Especialista (OTP) · COMPLETADO
- Mejor campeón por jugador y ranking: victorias con ese campeón → WR → KDA acumulado con ese campeón → posición compartida. Sin mínimo ni campeón declarado.
- Pruebas unitarias en `challenges.test.ts`, integración real y E2E `req-rf66-categorias-premios.spec.ts`.

## RF-68 — Partidas con KDA perfecto · COMPLETADO
- `isPerfectKdaMatch`: `deaths === 0 && kills + assists >= 1`, gane o pierda; los remakes no cuentan.
- Visible en: tablero de Mejor KDA (desempate), nuevo tablero "Partidas con KDA perfecto" en `/stats`, y perfil (total, % y por campeón).

## RF-67 — Mejor KDA · COMPLETADO
- Requiere **más de 100** partidas válidas (100 no cumple; 101 sí; probado 99/100/101 y en la base real).
- Desempate: más partidas perfectas → posición compartida. Lista desplegable de quienes aún no cumplen con "faltan N".

## RF-69 — Mejor Racha · COMPLETADO
- Mejor racha → segunda mejor racha (bloque distinto) → KDA acumulado de la mejor racha (entre rachas de igual longitud máxima, la de mayor KDA) → compartida. Remakes no suman ni cortan; una derrota corta.
- Probado con el ejemplo oficial A–D. El perfil muestra racha actual, mejor, segunda e historial de rachas.

## RF-71 — Conducta competitiva y estados administrativos · COMPLETADO
- Reglamento (`/reglamento`): conductas prohibidas, sanciones (advertencia, suspensión, pérdida de premios, descalificación) y sistema progresivo de flameo. Se aclara que las malas estadísticas **no** son infracción y que **no hay sanciones automáticas**.
- Esquema (migración RF-71 + `/api/setup` idempotente): `competition_status` (`active | withdrawn | suspended | disqualified`), `prize_eligible`, tabla privada `participant_sanctions`. No hay interfaz pública de sanciones ni se modificó ningún participante real.
- Efecto en premios: retirados, descalificados y sin derecho a premios ven su rendimiento pero no aparecen en clasificaciones con premio; suspendido sigue elegible (el efecto de la suspensión está pendiente de definición).

## RF-70 — Perseverancia · COMPLETADO
- Penúltimo del ranking general entre elegibles, conservando el orden del ranking. Elegibles: > 100 partidas, ≥ 5 en los últimos 7 días del torneo, no retirado, no descalificado, con derecho a premio.
- Estados: provisional (en curso), final, sin ganador (< 2 elegibles), empate pendiente de resolución administrativa. Tabla pública de requisitos. Probado con el ejemplo oficial (gana C).

## RF-72 — El Constante · COMPLETADO
- Días distintos (America/Santiago) con ≥ 3 partidas válidas; un punto por día como máximo.
- Calendario de constancia en el perfil (cumplido, parcial, sin partidas, en curso, sin información, futuro), días transcurridos y restantes, %, partidas que faltan hoy y posición.
- Sorteo verificable para empates (`src/lib/constantDraw.ts` + `scripts/admin/constant-draw.mjs`): SHA-256(semilla pública | Riot IDs ordenados) mod n, igual probabilidad (probado estadísticamente), registro **inmutable** en `prize_draws` (`ON CONFLICT DO NOTHING`). `/api/challenges` lo muestra solo si el ganador sigue entre los empatados. El sorteo se probó **solo en testing con candidatos ficticios**; no se ejecutó ningún sorteo real.

## RF-73 — Streams en Inicio · COMPLETADO (revisión manual con Twitch real pendiente)
- `/api/twitch/live`: consultas Helix por lotes de 100, avatares en lote con caché de 6 h, renovación de token ante 401, caché de 60 s; `status: ok | error | unconfigured` (los errores no se cachean ni exponen detalles).
- Consulta compartida en el cliente (`useTwitchLiveQuery`, cada **90 s**, pausada con la pestaña oculta) usada por Inicio, la Navbar y el panel de streams: sin solicitudes duplicadas.
- Banner de Inicio: reproductor oficial (~60 %), lista en directo (~15 %), información (~25 %); en tableta y móvil se apila. **Un solo** reproductor, silenciado, con `parent` del dominio actual (+ `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS` opcional); cambiar de stream solo cambia el canal, sin recargar. El módulo se carga bajo demanda (Inicio se mantiene en 124 kB).
- No se reactivó el contenido oculto del banner (`FEATURES.homeHeroContent` sigue en `false`); flag nuevo `FEATURES.homeStreams`.
- Pruebas: utilidades puras, ruta (lotes, 401, error, sin configurar), componente (1, 2, 3, 6 streams; cambio sin recarga) y E2E con 1/2/3/6 streams, cambio de stream, actualización periódica (reloj simulado) en escritorio y móvil. El reproductor se sustituye por una página local: **ninguna prueba contacta Twitch**.

## RF-74 — Estado vacío (TV durmiendo) · COMPLETADO
- SVG propio con "Z" flotantes; con `prefers-reduced-motion` la animación se desactiva (verificado en E2E).
- Textos exactos: "No hay participantes en directo" / "Cuando un participante comience a transmitir, podrás ver su stream aquí."; error: "No se pudo comprobar el estado de los streams." (distinto del estado vacío). Si una actualización falla con datos previos, se conservan los últimos streams con un aviso.

## RF-65 — Validación final y auditoría · COMPLETADO

# Informe final — Ciclo 2

## Resumen ejecutivo
Los 15 requerimientos quedaron **COMPLETADOS**, sin bloqueos ni fallos. RF-73 tiene una revisión manual pendiente con un stream real de Twitch. Las seis categorías de premios tienen criterios confirmados implementados como funciones puras con pruebas, visibles en `/stats`, en el perfil y en el reglamento. Las pruebas reales corren contra la rama Neon `testing` (aislamiento verificado; sin datos remanentes). Las dependencias de producción quedaron sin vulnerabilidades conocidas. Inicio ahora muestra las transmisiones en directo. No se hicieron commits, push, merge, PR ni despliegues; no se tocó producción ni `.env*`.

## Validaciones (comparación con la línea base del ciclo 1)
| Validación | Ciclo 1 | Ciclo 2 |
|---|---|---|
| `pnpm typecheck` | ✅ | ✅ |
| `pnpm lint` / `pnpm lint:e2e` | ✅ / ✅ | ✅ / ✅ |
| `pnpm test` (unitarias) | 291 pruebas / 50 archivos | **375 pruebas / 62 archivos**, 0 fallos |
| `pnpm test:db` (base real `testing`) | — | **11/11** (2 archivos) |
| `pnpm build` / `pnpm build:isolated` | ✅ | ✅ / ✅ |
| E2E (Chromium, 1 worker, puerto 3100, headless) | 36 aprobadas / 12 omitidas | **67 aprobadas / 11 omitidas**, 0 fallos |
| `pnpm validate` (todo, al cierre) | ✅ | ✅ (código de salida 0) |
| `pnpm audit --prod` | 13 vulnerabilidades | **0** |
| `pnpm audit` (incluye desarrollo) | 21 | 2 moderadas (`minimatch`, desarrollo) |

Las 11 omisiones son intencionales: verificaciones que basta ejecutar en un proyecto (escritorio), y la comprobación "el servidor no alcanza producción", que se omite cuando hay base exclusiva de pruebas configurada (la plantilla `@db` ahora se ejecuta y aprueba).

### First Load JS (build de producción)
| Ruta | Línea base | Ciclo 2 | Nota |
|---|---|---|---|
| `/` | 124 kB | **124 kB** | Streams cargados bajo demanda |
| `/ranking` | 127 kB | **127 kB** | |
| `/stats` | 126 kB | **132 kB** (+6) | Nuevos tableros: Perseverancia, partidas perfectas, pendientes de KDA, El Constante |
| `/player/[riotId]` | 123 kB | **123 kB** | Actividad del torneo cargada bajo demanda |

## Seguridad
- Sin secretos en código, pruebas, registros, documentos ni capturas; las salidas de comandos se filtraron para no mostrar cadenas de conexión. `NEXT_PUBLIC_*` no se usa para secretos.
- Escritura y migraciones solo en la rama `testing` verificada (endpoint y `branch_id`); borrado solo de filas ficticias propias.
- Sin llamadas a `/api/setup`, `/api/snapshot` ni `/api/ingest-matches`; sin llamadas reales a Riot ni Twitch (fetch bloqueado en `@db`, red externa bloqueada en E2E).
- Importador con clave exclusiva y comparación en tiempo constante; Twitch: logins validados antes de construir URLs y errores registrados sin detalles sensibles.

## Hallazgos de la auditoría del ciclo 1 (20)
- **Corregidos:** #1 (retirados excluidos de premios), #2 y #3 (índices), #4 (importación concurrente + invalidación de caché), #5 (clave exclusiva de importación), #7 (dependencias de `useMemo`), #8 (KDA duplicado), #11 parcial (constante `KDA_MIN_GAMES` huérfana eliminada), #13, #14 (clave por Riot ID en vez de alias), #17 (comparación en tiempo constante).
- **Documentados, fuera de alcance (no se cambió funcionalidad existente):** #6 marca de sincronización global (sugerido `last_ingest_at` por participante), #9 lógica de winrate/racha del leaderboard separada de `src/lib/streaks.ts`, #10 llamadas a la API de espectador, #12 `/api/setup` no crea los `CHECK` (los aplican los scripts SQL), #15 PUUID almacenado no aprovechado, #16 la predicción promedia 8 días en vez de 7, #18 caché de servidor sin límite de tamaño, #19 el leaderboard trae todas las partidas, #20 algunas fechas del perfil usan la zona del navegador.

## Decisiones tomadas
- Remake = partida de menos de 300 s (no hay indicador de remake en la base).
- El día de una partida es el de su hora de inicio en America/Santiago.
- Suspendido conserva el derecho a premios mientras no se defina el efecto de la suspensión.
- El sorteo de El Constante no se ejecuta al consultar páginas: lo corre la administración una vez y queda registrado de forma inmutable.
- Intervalo de consulta de streams: 90 s (dentro del rango 60–120 s); por defecto se muestra el stream con más espectadores.
- La Navbar y el panel de streams pasaron a la consulta compartida (mismo comportamiento visible, menos solicitudes).

## Pendiente de definición (no se inventó)
Hora exacta de inicio y cierre del torneo; efecto de una suspensión sobre las partidas; acumulación de premios por una misma persona; destino de un premio sin ganador.

## Checklist de revisión manual
1. Aplicar en producción, en orden, `scripts/sql/2026-12-rf02-…`, `…-rf71-…` y `…-rf64-indexes.sql`, tras ejecutar su consulta previa de duplicados de Riot ID.
2. Configurar `ADMIN_IMPORT_SECRET` (≥ 32 caracteres, distinto de los demás secretos) en Vercel.
3. Con un participante realmente en directo: verificar en el dominio de producción que el video carga silenciado y sin error de `parent` (y en `*.vercel.app` si se usa).
4. Revisar el reglamento publicado (`/reglamento`) con la administración.
5. Revisar visualmente las evidencias en `evidencias/capturas/RF-63`, `RF-66`…`RF-74` y el reporte `evidencias/playwright-report/index.html` (abrir manualmente).
6. Al cierre del torneo, si hay empate en El Constante: ejecutar `scripts/admin/constant-draw.mjs` con una semilla pública anunciada de antemano.

## Estado de Git
Rama `feature/automated-development-workflow` (último commit `6b40a73`). Todos los cambios de ambos ciclos quedan **sin commit** en el árbol de trabajo para revisión: archivos modificados y nuevos (`git status`). No se ejecutaron commits, push, merge, cambios de rama ni comandos destructivos.

---

# Ciclo de simulación — RF-84 … RF-89 (2026-12-06)

Ciclo independiente: modo de simulación con datos JSON ficticios. Guía completa en
`docs/MODO_SIMULACION.md`. No se modificaron reglas del torneo, fechas reales, archivos `.env*`,
permisos de Claude Code ni funcionalidades ajenas a la simulación. RF-75 … RF-83 no se implementaron.

## RF-85 — Datos ficticios y generador · COMPLETADO

- `mocks/generate.ts` (semilla 20270115, PRNG mulberry32, sin red) y `mocks/types.ts`; `pnpm mock:generate [-- --seed --scale --start --days]`.
- Resultado con la semilla por defecto: **20 participantes, 6 servidores, 3.951 partidas (+1 solo de escenario), 555 snapshots, 72 campeones, 32 días** (15-ene-2027 → 16-feb-2027, hora de Chile), 6 canales (3 en directo), 16 pagos confirmados, 3 sanciones.
- Casos intencionales (no aleatorios): 0, 6, 99, 100, 101, >200 y >300 partidas; gemelos de KDA, de racha y de constancia; dúo con mismo rango/LP y mismas victorias con el principal; KDA perfecto; 0/0/0; 13 remakes; cerca de medianoche; rachas >10; días con 0/1/2/3+ partidas; días sin snapshots; recuperación retroactiva; suspendido, descalificado, 2 retirados; Perseverancia elegible y no elegible.
- Pruebas: `mocks/generate.test.ts` (8): determinismo, volúmenes, rangos y estados, umbrales exactos, casos especiales, gemelos, snapshots, identificadores ficticios.

## RF-84 — `pnpm dev:mock` · COMPLETADO

- `scripts/dev-mock.mjs`: puerto 3101 (o el siguiente libre), entorno inerte, compila en `.next-mock/`.
- Capa de datos alternativa: `src/lib/db.ts` usa `createMockSql()` (`src/mock/server/sql.ts`) en simulación: reconoce las 30 consultas de la app y devuelve filas con los tipos de Neon. Las rutas, cálculos y componentes son los reales; no hay estadísticas precalculadas.
- Riot/Twitch: `src/mock/server/fetchInterceptor.ts` instalado por `instrumentation.ts`. Reloj simulado (`src/mock/clock.ts`) en servidor e inyectado en el navegador antes de hidratar (`src/mock/client/MockHead.tsx`).
- Indicador **MODO SIMULACIÓN** en el panel (solo en este modo).
- `pnpm dev` y `pnpm test:db` sin cambios.

## RF-88 — Aislamiento · COMPLETADO

Ver tabla en `docs/MODO_SIMULACION.md` §7. Resumen: guardia `NODE_ENV=development` + `SOLOGAE_MOCK=1` + fuera de Vercel; `.env*` neutralizados leyendo solo nombres; base de datos `.invalid` + emulador; `fetch` externo bloqueado (incluido Neon); procesos reales 403; `/api/mock/*` 404 fuera del modo; caché de Next y de navegador desactivadas en simulación; panel y datos fuera del bundle público; operaciones administrativas solo en memoria.

- Pruebas: `src/mock/guard.test.ts` (5), `scripts/dev-mock.test.ts` (3), `src/mock/server/mockRoutes.test.ts` (8, incluye escrituras bloqueadas y hosts bloqueados), `tests/e2e/req-rf88-aislamiento-simulacion.spec.ts` (servidor normal: 404 aunque se intente por URL/cookie, HTML sin reloj ni panel), `tests/e2e-mock/req-rf88-aislamiento.spec.ts` (403 en procesos reales, JSON no servidos).
- `pnpm build:isolated && pnpm mock:check-bundle`: OK, 85 archivos públicos sin rastros. Repetido con `SOLOGAE_MOCK=1 NEXT_PUBLIC_SOLOGAE_MOCK=1` durante el build: OK (el build sigue siendo de producción normal).

## RF-86 — Panel de simulación · COMPLETADO

`src/mock/client/MockPanel.tsx` (+ CSS), cargado por `MockPanelLoader` solo en simulación. Evento (Próximamente/En curso/Finalizado, día y hora, fecha exacta, detener reloj), 12 escenarios rápidos (`src/mock/server/scenarios.ts`), Twitch sin recarga, pozo (pagos registrados/estimado/cantidad fija/insuficientes, con la lógica real de distribución vía `usePrizeDistribution`), administración simulada (activo, estado, derecho a premios, pago, sanción, sorteo con `runConstantDraw`), Restablecer, minimizar. API: `app/api/mock/[...path]/route.ts`.

## RF-87 — Streams simulados · COMPLETADO

`streamEmbedUrl` en `src/lib/twitch/liveStreams.ts`: en simulación usa `/api/mock/player` (animación local 16:9, silenciada, sin video ni contenido de terceros) y miniaturas SVG locales; fuera de la simulación, el reproductor oficial (sin cambios). E2E: selección, cambio sin recarga, fin de stream, 0/6 streams, vacío (TV), error. La simulación **no sustituye** la revisión manual del reproductor oficial de Twitch.

## RF-89 — Validación completa · COMPLETADO

| Validación | Resultado |
|---|---|
| `pnpm typecheck` | OK |
| `pnpm lint` / `pnpm lint:e2e` | OK, sin advertencias |
| `pnpm test` | **399 pruebas / 66 archivos OK** (ciclo 2: 375 / 62; +24 del modo simulación) |
| `pnpm build:isolated` | OK. First Load JS sin cambios: `/` 124 kB, `/ranking` 127 kB, `/stats` 132 kB, `/player` 123 kB |
| `pnpm mock:check-bundle` | OK (también con las variables de simulación definidas en el build) |
| `pnpm test:e2e` (suite del ciclo 2 + RF-88) | **71 passed, 11 skipped** (intencionales, iguales al ciclo 2) |
| `pnpm test:e2e:mock` | **27 passed, 1 skipped** (recorrido de los 20 perfiles solo en escritorio) |
| `pnpm test:db` | **No ejecutado** por indicación (sin Neon en este ciclo) |

Las seis categorías verificadas con la lógica real sobre los datos ficticios (`/api/challenges`): Campeón general (Aurora Boreal), Especialista (Aurora Boreal, Ahri; dúo empatado en victorias resuelto por desempate), Mejor KDA (Kraken Azul; Umbral 101 entra, 99/100 no; empate exacto con su escenario), Mejor Racha (Racha Dorada 14; empate con su escenario; Descalificado excluido), Perseverancia (Plata Sin Semana no elegible; "insuficiente" con su escenario; ganador al cierre), El Constante (32 días; empate y sorteo registrado). Pozo: cambia con los pagos del panel. Todo varía con la fecha simulada (antes del inicio: 0 partidas; mitad; cierre).

Evidencias: `evidencias/capturas/RF-89/{desktop,mobile}/` (17 + 17 capturas), `evidencias/playwright-report-mock/index.html`.

### Archivos

- **Nuevos:** `mocks/generate.ts`, `mocks/types.ts`, `mocks/generate.test.ts`, `mocks/data/*.json` (8), `src/mock/guard.ts`, `src/mock/clock.ts`, `src/mock/server/{store,sql,fetchInterceptor,scenarios,media,register}.ts`, `src/mock/client/{runtime.ts,MockHead.tsx,MockPanelLoader.tsx,MockPanel.tsx,MockPanel.css}`, `app/api/mock/[...path]/route.ts`, `instrumentation.ts`, `scripts/dev-mock.mjs`, `scripts/mock/noop-cache-handler.cjs`, `scripts/mock/check-bundle.mjs`, `playwright.mock.config.ts`, `tests/e2e-mock/*`, `tests/e2e/req-rf88-aislamiento-simulacion.spec.ts`, pruebas unitarias, `docs/MODO_SIMULACION.md`.
- **Modificados (mínimos):** `src/lib/db.ts` (selección del cliente), `src/lib/serverCache.ts` (sin caché en simulación), `middleware.ts` (reglas de simulación), `next.config.ts` (carpeta y caché solo en simulación), `app/layout.tsx` (reloj y panel solo en simulación), `src/lib/twitch/liveStreams.ts` + `HomeStreams` + `RightPanel` (`streamEmbedUrl`), `src/hooks/usePrizeDistribution.ts` (pagos del panel en simulación), `package.json` (scripts), `.gitignore` (`/.next-mock/`), `vitest.config.mts` (excluye `.next-mock` y `tests/e2e-mock`), `tsconfig.json` (`.next-mock/types` en `include`, lo exige Next).

### Decisiones tomadas

- La instalación de PGlite (Postgres en memoria) fue denegada; sin nuevas dependencias se optó por un emulador de las consultas conocidas que falla cerrado ante cualquier consulta nueva. Si se agrega una consulta a la app, hay que agregar su manejador en `src/mock/server/sql.ts` (la prueba de rutas lo detecta).
- Fecha del evento simulado ficticia (2027) para no tocar las fechas reales; la fecha simulada inicial es el día 20 a las 21:30.
- Los escenarios rápidos fijan la fecha y detienen el reloj, para resultados reproducibles.
- Las imágenes de Data Dragon se permiten en el navegador (CDN público sin credenciales); en el servidor se bloquean.
- `Cache-Control: no-store` en `/api` solo en simulación: el `stale-while-revalidate` de producción haría que el navegador mostrara datos del escenario anterior.
- Observación sin cambios (fuera de alcance): el ranking general y "Jugadores destacados" muestran también a participantes descalificados (comportamiento existente; las categorías con premio sí los excluyen).

### Confirmación de aislamiento

En este ciclo no hubo conexiones a Neon (producción ni testing), ni llamadas a Riot o Twitch, ni migraciones, ni procesos automáticos reales, ni sorteos reales, ni modificaciones de `.env*`. No se hicieron commits, push, merges ni despliegues. No quedan servidores en ejecución.

---

# Tercer ciclo autónomo (RF-75 … RF-83, RF-90 … RF-96)

> Iniciado el 2026-12-07 en `feature/automated-development-workflow`, sobre los cambios sin commit de los ciclos anteriores. Cola: `docs/TAREAS_PENDIENTES.md` (sección "Tercer ciclo").
> Evidencias: `evidencias/capturas/<RF>/<resolución>/{antes,despues}-*.png` en 1920×1080, 1440×900, 1280×720, 768×1024, 390×844 y 360×800 (generadas por `tests/e2e-mock/ciclo3-capturas.spec.ts`; las "antes" se tomaron con el código previo, con `CAPTURE_PHASE=antes`).

## Fase 1 — Correcciones visuales y funcionales

### RF-90 — Iconos de campeones en Especialista · COMPLETADO

- **Causa:** la fila de `.chl-board` era una cuadrícula de 3 columnas (posición · participante · valor), pero en Especialista se agregaba un cuarto hijo (el icono). La cuadrícula lo colocaba en la columna del nombre y desplazaba el resto a una segunda fila implícita: el icono quedaba sobre el nombre y las estadísticas.
- **Corrección:** `Board` usa la variante `.chl-board--icon` (columnas `1.6rem · 36px · 1fr · auto`): el icono tiene su propia columna, cuadrada (36×36, `aspect-ratio: 1`, `object-fit: cover`), con `FallbackImage` + inicial si no hay imagen, `alt` = nombre del campeón (`getChampionImageUrl`, helper existente). Sin posicionamiento absoluto.
- **Prueba E2E** (`tests/e2e-mock/req-ciclo3-desafios.spec.ts`): en cada fila, el icono termina antes del nombre, el nombre antes de la métrica, y el icono es cuadrado; `alt="Ahri"` para Aurora Boreal. Verificado visualmente con Aurora Boreal (Ahri), Kraken Azul (Thresh), Dúo Sur A (Caitlyn), Dúo Sur B (Lulu); Kraken Rojo aparece en Mejor KDA/racha (su campeón principal no está en el top 5 de Especialista).
- Capturas: `RF-90/<res>/{antes,despues}-especialista.png`.

### RF-91 — Descripciones breves + tooltip · COMPLETADO

- `src/constants/prizes.ts` es la fuente única: `summary` (las seis descripciones breves pedidas, literales), `description` (texto completo anterior, sin cambios) y `rules` (clasificación, desempate, requisitos, condiciones especiales). No cambia ninguna regla.
- Nuevo `src/components/InfoTooltip`: botón `ⓘ` con `aria-label="Reglas de <categoría>"`, `role="tooltip"` + `aria-describedby`. Abre con mouse, con foco de teclado y con toque (lo fija); cierra con Escape, al tocar fuera o al perder el foco. Posición `fixed` calculada desde el botón, dentro del área visible (bajo la barra superior y sobre la barra de pestañas móvil), con alto máximo y scroll interno: no se recorta ni desplaza las tarjetas.
- Pruebas: `src/constants/prizes.test.ts` (textos exactos y reglas completas), E2E de teclado/mouse (desktop) y toque/toque fuera (Pixel 7), límites de la ventana y de la barra de pestañas.

### RF-93 — Tarjetas homogéneas · COMPLETADO

- `.chl-grid`: 1 columna (< 700 px), 2 columnas (700–1099 px), 3 columnas (≥ 1100 px) → 3 × 2 en escritorio, sin la fila 4 + 2 anterior.
- Encabezado común: nombre + ⓘ + estado (Próximamente / Provisional / Resultado final según la fase del torneo) a la izquierda, monto a la derecha, descripción breve debajo y separador. Mismo padding, bordes, alto mínimo de fila (3.3 rem), tamaños de título y posición del premio en las seis.
- E2E: en ≥ 1100 px las seis tarjetas quedan en exactamente dos filas.

### RF-94 — Textos truncados · COMPLETADO

- Se eliminaron `text-overflow: ellipsis` y `white-space: nowrap` de nombres y datos secundarios: los nombres largos se parten (`overflow-wrap: anywhere`) y los datos secundarios son elementos cortos que pasan a la línea siguiente. La métrica principal va a la derecha, con su unidad debajo.
- Contenido por categoría: Campeón general (región · rango · distancia al líder | LP), Mejor Racha (2.ª racha · KDA de la racha · en curso | victorias), Especialista (campeón · WR · PJ | victorias; detalle completo con derrotas y KDA en el `title` de la fila), Mejor KDA (partidas · perfectas | KDA), Perseverancia (posición general · PJ · última semana | candidato/ganador/posición entre elegibles), El Constante (% de constancia · días transcurridos | días). Cada nombre sigue enlazando al perfil.
- E2E: ningún nombre ni dato secundario de las clasificaciones tiene `scrollWidth > clientWidth` (desktop y móvil).

### RF-95 — Tarjeta de Perseverancia compacta · COMPLETADO

- Se reemplazó la tabla con scroll horizontal y el pie de requisitos repetido por: estado (una línea), vista compacta con los últimos 4 elegibles (donde se decide el penúltimo; candidato/ganador destacado) y "Ver clasificación completa (N)" desplegable, sin tabla: por participante, posición general, estado (Elegible / Elegible (provisional) / motivo: Descalificado, Retirado, Sin derecho a premios, No elegible) y los tres requisitos con icono accesible (`cumple`, `en progreso`, `pendiente de evaluación`, `no cumple`). Condiciones completas en el tooltip.
- `tests/e2e/req-rf66-categorias-premios.spec.ts` se actualizó a la nueva estructura (misma verificación: 5 participantes, MockGamma "no cumple" con 85 partidas).

### RF-96 — Elegibilidad provisional de Perseverancia · COMPLETADO

- **Causa:** `computePerseverance` exigía "≥ 5 partidas en la última semana" en cualquier momento. Antes de la última semana nadie puede cumplirlo, así que con el torneo en curso todos quedaban no elegibles y se mostraba "Menos de dos participantes cumplen los requisitos: por ahora no hay ganador".
- **Corrección** (`src/lib/challenges.ts`): `perseverancePhase` (`not_started`, `before_last_week`, `last_week`, `closed`, con la misma ventana `lastWeekWindow` = [fin − 7 días, fin)) y `perseveranceRequirements` (misma regla en desafíos y perfil). Estado de cada requisito: `met`, `in_progress` (aún puede cumplirse; con cuántas faltan), `pending` (no evaluable todavía), `failed` (solo al cierre). Antes del cierre la actividad final no excluye a nadie y todo es provisional; al cierre se evalúa todo, se elige el penúltimo elegible, < 2 elegibles → sin ganador, empate en el penúltimo → pendiente administrativo. Los criterios oficiales no cambian.
- Pruebas: 6 unitarias nuevas (antes/durante/después de la última semana, antes del inicio, límites de fase) + E2E con los escenarios `middle`, `lastWeek` y `finished` del panel (Plata Sin Semana: pendiente → "faltan" → no cumple; ganador final Bronce Tenaz).
- Capturas: `RF-95/<res>/despues-perseverancia-antes-ultima-semana.png`, `RF-96/<res>/despues-perseverancia-{ultima-semana,final}.png`.

### RF-92 — Participantes no elegibles en premios · COMPLETADO

- **Causa (investigada):** no era un problema del emulador. `/api/challenges` ya excluía a descalificados/retirados/sin derecho de Especialista, KDA, Racha, Constante y Perseverancia, pero la tarjeta **Campeón general** se armaba directamente con `/api/leaderboard`, que no traía el estado administrativo; igual "Jugadores destacados" de Inicio. Afecta también al funcionamiento real (misma ruta y componente), no solo a la simulación.
- **Corrección:**
  - `/api/leaderboard` agrega `competition_status` y `prize_eligible` (vía `to_jsonb(participants) ->> …`, funciona antes y después de la migración de RF-71) → `base.competitionStatus` / `base.prizeEligible`. Manejador del emulador actualizado.
  - Nuevo `src/lib/eligibility.ts` (liviano, sin la lógica de partidas): `isPrizeEligible`, `prizeIneligibilityReason`, `leaderboardAdminFlags`, `prizeEligibleRows`. `challenges.ts` los reexporta (sin duplicar).
  - Campeón general y el progreso del perfil cuentan posiciones solo entre habilitados (con nota "No incluye a N participantes sin derecho a premios"); "Jugadores destacados" filtra igual; el ranking general los mantiene (información histórica) con la etiqueta **Descalificado / Retirado / Sin derecho a premios**; "Partidas con KDA perfecto" (estadística, no premio) los marca con la misma etiqueta.
  - Suspendidos: sin cambios (siguen elegibles; efecto no definido por la administración).
- Pruebas: `src/lib/eligibility.test.ts`; `src/mock/server/mockRoutes.test.ts` (Descalificado con el mejor KDA/racha/perfectas y alto rango excluido de las seis; retirados excluidos; cambio de derecho a premios del líder lo excluye; suspendido conserva; restablecer lo devuelve); E2E de Campeón general, destacados, ranking y cambio desde la administración simulada + restablecimiento.
- Capturas: `RF-92/<res>/{antes,despues}-campeon-general-final.png` (antes: "Descalificado" 2.º/4.º).

### Incidencia de prueba (registrada)

Una primera ejecución de las capturas se colgó en la primera prueba (1920×1080) durante la compilación inicial de `next dev` (Fast Refresh) y la página dejó de responder; la misma secuencia aislada y dos ejecuciones completas posteriores pasaron. Se atribuye a la primera compilación en frío del servidor de desarrollo; se mantiene bajo observación en la validación final.

## Fase 2 — Hallazgos técnicos

### RF-83 — Fechas y horas en America/Santiago · COMPLETADO

- Helpers centralizados en `src/constants/events.ts`: `formatEventTime`, `formatEventDayMonth`, `formatEventShortDateTime` ("23 nov., 21:30") y `formatCalendarDayMonth` (fechas de calendario `YYYY-MM-DD` sin desfase por zona).
- Reemplazan los formateos locales del navegador en el detalle del ranking (`RowDetail`), el perfil (`PlayerProfile`), Estadísticas (`StatsPage`) y Partidas en vivo (hora de reintento con "(hora de Chile)").
- Pruebas: medianoche, cambio de horario (−4/−3) y fechas de calendario; pasan también con `TZ=Asia/Tokyo`.

### RF-76 — Win rate y rachas unificados · COMPLETADO

- **Causa:** varias consultas agregadas (insights, detalle, tops, estadísticas del torneo, predicción) contaban remakes, mientras desafíos y el histórico los excluían. Además, el histórico conservaba el último duplicado de una partida y `validTournamentMatches`, el primero.
- **Corrección:** misma condición de remake (`game_duration IS NULL OR game_duration >= 300`, constante `REMAKE_SQL_CONDITION` documentada en `src/lib/matchRules.ts`) en las seis rutas. `normalizeMatches` delega en `validTournamentMatches`. `calcWinrate` se usa en el perfil, las estadísticas del torneo y el histórico. El emulador SQL aplica el mismo filtro.
- Prueba `src/mock/server/statsConsistency.test.ts` (rutas reales sobre los datos ficticios, con remakes y partidas recuperadas tarde):
  - ranking, desafíos, estadísticas, predicción y perfil coinciden en partidas, victorias y WR de cada participante;
  - la mejor racha y las partidas acumuladas del histórico coinciden con Mejor Racha;
  - las seis consultas contienen la condición de remake.

### RF-75 — Última sincronización individual · COMPLETADO (migración propuesta, no aplicada)

- **Antes:** `/api/player/history` estimaba una única fecha global (última inserción o fin de la última partida de cualquier participante). Un participante que no jugaba parecía desactualizado, y uno con errores de Riot parecía al día.
- **Nueva tabla propuesta** `participant_sync_status` (`scripts/sql/2026-12-rf75-participant-sync.sql`, idempotente) con:
  - último intento, último éxito y código del último error (lista cerrada; nunca texto de Riot);
  - `updated_at`.
  - Se evaluó agregar `last_ingest_at` en `participants`. Se descartó: no distingue el intento del éxito ni guarda el error.
- **`runIngestion`** registra por participante, al terminar:
  - éxito si el listado y todos sus detalles se procesaron;
  - si no, el código `puuid_unresolved`, `list_failed`, `detail_pending`, `save_failed` o `unexpected`.
  - Quien no alcanzó a revisarse por el deadline no cuenta como intento.
  - Un error conserva el último éxito anterior.
  - Sin la tabla (error 42P01), la ingesta termina igual e informa `syncStatus: "table_missing"`.
- **`/api/player/history`** entrega `sync`: último intento, último éxito, error, última partida, último snapshot, `source` (`registro`, `global` o `none`) y `stale`.
  - `stale` = más de 26 h sin éxito (cron diario 09:00 UTC) o un error vigente.
  - `lastSyncMs` pasa a ser el último éxito del participante. Sin la tabla, usa la estimación global anterior, que se rotula como "estimación general".
- **Perfil:** "Evolución del rendimiento" muestra el estado de sincronización. `src/lib/syncStatusShared.ts` es la parte sin base de datos que usa el cliente.
- **Simulación:** estados reproducibles según la fecha simulada (`src/mock/server/syncStates.ts`, documentados en `docs/MODO_SIMULACION.md`), sin cambiar la semilla ni los JSON.
  - Hierro Nocturno: días 10–12.
  - Umbral 100: desde el día 25.
  - Recién Llegado: nunca sincronizó.
  - El último éxito nunca es anterior a una partida ya guardada (corregido tras revisar la captura).
- **Pruebas:**
  - 4 de ingesta: éxito con y sin partidas nuevas, error de detalle que conserva el último éxito, PUUID irresoluble, migración sin aplicar;
  - 4 de reglas;
  - 2 de rutas en simulación;
  - E2E `tests/e2e-mock/req-rf75-sincronizacion.spec.ts` en escritorio y móvil.
- **Capturas:** `RF-75/{desktop,mobile}/0{1-al-dia,2-desactualizado,3-sin-cuenta}.png`.

### RF-79 — Reutilizar el PUUID almacenado · COMPLETADO

- **Auditoría:** ranking, predicción, snapshot, estadísticas del torneo e ingesta ya pasaban el PUUID guardado. Las excepciones:
  - `/api/player` siempre consultaba `account/v1 by-riot-id`;
  - `/api/riot` pasaba `null` como PUUID.
- **Corrección:**
  - `findParticipantByRiotId` devuelve también el `puuid`.
  - `/api/player` y `/api/riot` lo usan, con una llamada menos por perfil.
- **Cuándo se vuelve a consultar Riot por Riot ID** (documentado en `RiotServerService`):
  - solo si no hay PUUID, o si Riot rechaza el guardado con HTTP 400 (PUUID cifrado con otra clave de API), una sola vez;
  - nunca ante 404, 429 ni 5xx;
  - un cambio de Riot ID no invalida el PUUID.
  - `/api/snapshot` guarda el PUUID si cambió en esa verificación.
- `getLeagueEntries` ya no registra el cuerpo de la respuesta de Riot.
- **Pruebas:** `src/services/RiotServerService.test.ts` (4) y `app/api/player/route.test.ts` (+2).

### RF-77 — Llamadas a la API de espectador · COMPLETADO

- **Auditoría:** ranking, `/api/riot/active-game` y `/api/riot/live-games` consultaban spectator-v5 cada uno por su cuenta. Eso daba hasta 3 llamadas por participante y por recarga. Los participantes sin PUUID ya se omitían.
- **Corrección:** `src/lib/spectator.ts` (`fetchActiveGame`) es la consulta única. Caché de 30 s por PUUID con coalescencia de peticiones en vuelo; 404 y errores equivalen a "sin partida".
- **Medición (solo simulación, caché activa):** al cargar ranking, active-game y live-games se hace **1 llamada por participante con PUUID** (antes, 3). Dentro de los 30 s no se repite; al vencer, sí. Prueba: `src/mock/server/spectatorCalls.test.ts`.
- **No se hizo:** omitir a retirados o descalificados en spectator. Cambiaría lo que se muestra en el ranking; queda para decisión administrativa.

### RF-80 — Predicción con 7 días exactos · COMPLETADO

- **Causa:** `snapshot_date >= GREATEST(hoy - 7, inicio) AND <= fin` abarcaba 8 días de calendario.
- **Corrección:** `getPredictionSnapshotWindow(hoy, cfg)` en `src/constants/events.ts`.
  - Usa los últimos 7 días incluyendo el día de referencia (fecha de Chile), recortados al periodo del torneo.
  - El día de referencia es hoy o, con el torneo terminado, su último día. Antes, una vez terminado, el promedio usaba prácticamente solo el último día.
  - Antes del inicio la ventana queda vacía.
  - La ruta envía la ventana ya calculada y el emulador la respeta.
- **Pruebas:** 7 frente a 8 días, recorte al inicio, torneo terminado, cambio de mes, año y año bisiesto. La prueba de la ruta se actualizó a `["2026-11-24", "2026-11-30"]`.

### RF-81 — Caché del servidor acotada · COMPLETADO

- **`createServerCache` en `src/lib/serverCache.ts`:**
  - TTL;
  - máximo de 500 entradas con expulsión LRU (primero las vencidas, luego las menos usadas);
  - coalescencia de peticiones en vuelo;
  - invalidación por prefijo o total, que también descarta respuestas en vuelo iniciadas antes de invalidar;
  - los errores no se guardan;
  - estadísticas de aciertos, fallos y expulsiones.
- `withServerCache` e `invalidateServerCache` mantienen su firma. El importador sigue invalidando `api:`.
- En la simulación y en Vitest se mantiene sin caché, salvo con `SERVER_CACHE_IN_TESTS=1`.
- Sin dependencias nuevas. **Pruebas:** `src/lib/serverCache.test.ts` (6).

### RF-82 — Consultas del ranking · COMPLETADO

- **Antes:** una fila por partida de todos los participantes, agregada en Node.
- **Después:** dos consultas que agregan en la base:
  - totales por participante y posición (`GROUP BY`, con la última fecha para el desempate del rol);
  - últimas 10 partidas (`ROW_NUMBER() OVER (PARTITION BY …)`).
- El rol principal está en `src/lib/leaderboardRole.ts`. Una prueba aleatoria de 500 casos confirma que es idéntico a la moda anterior, incluidos empates y posiciones vacías.
- **Comparación** sobre los datos ficticios (`src/mock/server/leaderboardQueries.test.ts`). Partidas, victorias, derrotas, rol y racha son idénticos para cada participante.

| Momento | Filas antes (1 consulta) | Filas después (2 consultas) |
|---|---|---|
| Mitad del torneo (día 17) | 2.162 | 272 (86 por posición + 186 recientes) |
| Torneo terminado | 3.938 | 274 (88 + 186) |

- Los tiempos medidos son del emulador en memoria y no representan a Postgres, así que no se informan como mejora de rendimiento. Falta medir en Neon testing con `EXPLAIN ANALYZE`.
- El índice existente `match_participants_pid_ts_idx` cubre el `PARTITION BY participant_id ORDER BY game_start_timestamp`.
- Emulador: nuevos manejadores `leaderboard-por-posicion` y `leaderboard-recientes`. La consulta anterior queda solo como `leaderboard-partidas-legado`, para esta comparación.
- La prueba unitaria del ranking se adaptó a la nueva forma de las consultas, con las mismas aserciones más el rol y la ventana de la consulta de recientes.

### RF-78 — Consistencia del esquema · COMPLETADO (migraciones propuestas, no aplicadas)

- **Diferencias encontradas:**
  - `participants`, `rank_snapshots`, `match_participants` y la columna `puuid` existían solo en `/api/setup`, sin migración;
  - `/api/setup` no creaba el índice `participant_sanctions_participant_idx`;
  - faltaba la tabla de RF-75.
- **Corrección:**
  - Nueva `scripts/sql/2026-12-rf78-baseline.sql`: idéntica a setup, idempotente, va primero.
  - `/api/setup` crea el índice faltante y la tabla de RF-75 (no se ejecutó).
  - La lista de `apply-migrations.mjs` sigue el orden documentado.
  - Nuevo `docs/MIGRACIONES.md`.
- **Prueba estática** `app/api/setup/schemaConsistency.test.ts`:
  - mismas 6 tablas, columnas, columnas agregadas e índices;
  - orden aplicable;
  - toda migración listada está documentada;
  - sin `DROP`, `TRUNCATE`, `DELETE` ni `UPDATE`.
- **Hallazgo sin corregir (decisión administrativa):** `reset-sologae2.sql` hace `TRUNCATE participants` sin incluir las tablas que la referencian (`participant_sanctions` y, con RF-75, `participant_sync_status`). Postgres lo rechazaría. Es un script destructivo y no se modificó.
- La primera versión de la tabla de RF-75 usaba `ON DELETE CASCADE`. La prueba existente de `/api/setup`, que prohíbe la palabra `DELETE`, lo detectó. Se quitó, igual que en las demás claves foráneas.

## Fase 3 — Modo simulación

- Todo lo anterior funciona con `pnpm dev:mock`. El emulador SQL tiene manejadores para todas las consultas nuevas o modificadas: sincronización, búsqueda con `puuid`, ventana de predicción y consultas agregadas del ranking. Sigue rechazando las consultas desconocidas y las escrituras.
- Sin PGlite y sin dependencias nuevas. La semilla y los JSON no cambiaron.
- Corrección de las pruebas E2E de simulación: las capturas de `evidence()` se guardaban siempre en `RF-89/`. Ahora van a la carpeta del RF que indica el `describe`.

---

# Informe final — Tercer ciclo

## Estado de los 16 requerimientos

| RF | Estado |
|---|---|
| RF-90, RF-91, RF-93, RF-94, RF-95, RF-96, RF-92 | COMPLETADO |
| RF-83, RF-76, RF-79, RF-77, RF-80, RF-81, RF-82 | COMPLETADO |
| RF-75, RF-78 | COMPLETADO (migraciones propuestas, **no aplicadas** en ningún entorno) |

Ninguno quedó BLOQUEADO ni FALLIDO.

## Validación final (2026-12-07)

| Verificación | Línea base | Tercer ciclo |
|---|---|---|
| `pnpm typecheck` | 0 errores | **0 errores** |
| `pnpm lint` / `pnpm lint:e2e` | 0 | **0 / 0** |
| `pnpm test` (Vitest) | 399 pruebas / 66 archivos | **451 aprobadas / 76 archivos**, 0 fallos |
| `pnpm build:isolated` | OK | **OK** |
| `pnpm mock:check-bundle` | OK | **OK** (85 archivos públicos sin rastros de la simulación) |
| `pnpm test:e2e` (headless, 1 worker) | 71 | **71 aprobadas / 11 omitidas**, 0 fallos |
| `pnpm test:e2e:mock` (headless, 1 worker) | 27 | **45 aprobadas / 7 omitidas**, 0 fallos |
| `pnpm test:db` (Neon testing verificado por las guardas) | 11 | **11 aprobadas** |
| `pnpm audit --prod` | 0 | **0 vulnerabilidades** |

- **Omisiones intencionales:**
  - E2E: las mismas 11 del ciclo anterior.
  - E2E de simulación: las capturas multirresolución corren solo en escritorio (6). El recorrido de todos los perfiles se omite en móvil (1).
- **Pruebas de base de datos:** `E2E_DATABASE_URL` estaba disponible y las guardas verificaron la rama `testing`. Las migraciones nuevas (RF-75, RF-78) **no** se aplicaron allí: las pruebas no las necesitan y el código tolera su ausencia.
- **Ajustes de pruebas existentes (sin eliminar ninguna):**
  - ranking: la fixture del doble de base de datos se adaptó a la nueva forma de las consultas;
  - predicción: valores esperados de la ventana de 7 días;
  - RF-66: estructura nueva de Perseverancia.

## Migraciones

| Archivo | Estado |
|---|---|
| `2026-12-rf78-baseline.sql` | Propuesta; sin efecto en bases existentes |
| `2026-12-rf75-participant-sync.sql` | Propuesta; pendiente de aplicar (testing → producción, con autorización) |

Orden y reglas: `docs/MIGRACIONES.md`.

## Seguridad

- Sin acceso a producción. Sin llamadas a `/api/setup`, `/api/snapshot` ni `/api/ingest-matches`. Sin llamadas reales a Riot ni Twitch: las pruebas usan los dobles y el interceptor de la simulación.
- No se leyeron ni imprimieron valores de `.env*`; solo se comprobó si la variable existía. No se modificaron archivos `.env*` ni permisos.
- El registro de sincronización guarda solo códigos de error cerrados. Se eliminó el registro del cuerpo de las respuestas de Riot en `getLeagueEntries`.

## Decisiones tomadas

- **Umbral de desactualización:** 26 h (cron diario más margen). Un error vigente también marca la información como desactualizada.
- **Predicción:** con el torneo terminado usa los últimos 7 días del periodo.
- **Spectator:** errores 429 y 5xx se guardan 30 s como "sin partida".
- **Caché:** máximo de 500 entradas.
- **Ranking:** desempate del rol principal por la posición jugada más recientemente, igual que antes.

## Pendiente de decisión administrativa (no se definió)

- Aplicar las migraciones de RF-75 y RF-78.
- Corregir el `TRUNCATE` de `reset-sologae2.sql`.
- Omitir a retirados o descalificados en las consultas de spectator.
- Efecto de las suspensiones, acumulación de premios y redistribución de premios sin ganador (sin cambios).
- Medir RF-82 en Neon testing con `EXPLAIN ANALYZE`.

## Checklist de revisión manual (`pnpm dev:mock` → http://localhost:3101)

1. **/stats:**
   - seis tarjetas en 3 × 2 con encabezado homogéneo;
   - tooltip ⓘ con mouse, Tab, toque y Escape;
   - iconos de Especialista sin superposición;
   - Perseverancia compacta con "Ver clasificación completa".
2. **Panel, escenarios *Mitad*, *Última semana* y *Finalizado*:** Perseverancia cambia de "pendiente de evaluación" a "faltan N" y luego a resultado final.
3. **Panel de administración:** al descalificar al líder, desaparece de Campeón general y de "Jugadores destacados", y aparece con la etiqueta en el ranking. Restablecer lo devuelve.
4. **Perfiles, escenario *Última semana*:** `/player/AuroraBoreal~SIM` (al día), `/player/Umbral100~SIM` (desactualizado), `/player/RecienLlegado~SIM` (sin cuenta). Fechas "(hora de Chile)".
5. **Ranking y perfil:** las mismas partidas, victorias y WR que en Desafíos.

## Estado de Git

Sin commits, push, merge, Pull Requests ni despliegues. Todos los cambios quedan sin commit en `feature/automated-development-workflow`. No quedan servidores iniciados por este ciclo. Al cierre seguía activo en el puerto 3101 un `pnpm dev:mock` iniciado el 2026-12-06 a las 11:34, antes de este ciclo (probablemente la sesión de revisión manual). No se detuvo. Conviene reiniciarlo para que cargue los cambios del servidor y de la configuración.

---

# Ciclo 4 — Páginas informativas, contacto, privacidad y presentación (RF-102 … RF-113)

> 2026-12-08 · Rama `feature/legal-y-contacto` (creada desde develop; base `b3bc8e1`, solo `.gitignore` modificado antes del ciclo).
> **Línea base real:** esta rama no contiene `DEMO_MODE` ni los cambios de RF-101 (solo en `feature/sologae-demo`). Se trabajó y comparó contra ella.
> Pendientes administrativos/jurídicos: `docs/PENDIENTES_LEGALES.md`. Contacto: `docs/CONFIGURACION_CONTACTO.md`. DEMO: `docs/INTEGRACION_DEMO_CICLO4.md`.

## Revisión inicial (hallazgos confirmados antes de modificar)

- **Contacto (RF-108): confirmado.** `LEGAL_ROUTES.contact = "/terminos-y-condiciones#contacto"`: sin `NEXT_PUBLIC_CONTACT_URL`, "Contacto" del footer llevaba a los términos.
- **Footer:** aviso de Riot en inglés y español completos, dos párrafos casi idénticos; repetido otra vez íntegro en términos §9. Año del copyright ya dinámico (`CurrentYear`), sin valores fijos.
- **Términos:** 12 secciones; repetían conductas competitivas, sanciones y trampas del reglamento.
- **Privacidad:** útil (tabla de datos/origen/público) pero desactualizada: decía que el PUUID "puede incluirse en respuestas técnicas" (era cierto), sin contacto, sin bases de licitud ni derechos.
- **API públicas (RF-109): filtración de PUUID confirmada** en 6 rutas (ver RF-109).
- **Fechas (RF-111):** único formato visible con segundos: el periodo del torneo en Inicio (`formatEventRange`, "… 23:59:59").
- **Textos en inglés (RF-110):** "Stats" (pestaña móvil y columna del ranking), "Consultando Riot API", "Offline", "Stats & Elo", errores de API "Missing params", "Not found", "Riot error". No existían "Loading", "Error loading data", "No data", "Last update" ni "Coming soon".
- **Políticas de Riot:** revisadas `developer.riotgames.com/policies/general` (29-may-2025) y las guías comunitarias de LoL Esports (3-ago-2026). Resultado en `docs/PENDIENTES_LEGALES.md` §4.

## RF-102 — Footer simplificado · COMPLETADO
- Nuevo `src/components/RiotLegalNotice` (único lugar del aviso): traducción al español como texto principal + **texto oficial en inglés siempre visible, compacto** (`lang="en"`, etiqueta "Texto oficial:"). No se usó desplegable: la política exige "readily visible" y no confirma que un `<details>` lo cumpla. La traducción no se presenta como sustituto.
- Footer: misma distribución (SoloGae / Información / Legal), "Contacto" → `/contacto`. Se quitó el estilo `.sg-footer-legal` sin uso.
- Términos ya no repiten el aviso: remiten al pie de página.
- Pruebas: `Footer.test.tsx` (+1), `tests/e2e/req-rf102-footer.spec.ts`. Evidencias: `RF-102/{desktop,mobile}/footer-anterior.png` y `footer-nuevo.png`.

## RF-103 — Reglamento · COMPLETADO (decisiones administrativas pendientes)
- Reescrito en 10 secciones numeradas con índice: información general (tabla), requisitos, funcionamiento, pozo (tabla), categorías, conducta, sanciones (tabla), abandonos, decisiones pendientes, consultas.
- Fechas, montos y umbrales desde constantes (`ANNOUNCED_DATES`, `ENTRY_FEE_CLP`, `KDA_MIN_VALID_GAMES`, `PERSEVERANCE_*`, `CONSTANT_MIN_GAMES_PER_DAY`, `REMAKE_MAX_DURATION_SECONDS`, `PLATFORMS`).
- Sin inventar: Elo máximo, requisito de cuenta (discrepancia registrada), horas exactas, suspensiones, acumulación, premios sin ganador, devoluciones, empates no contemplados.
- Términos de jerga explicados (flameo, boosting, feeding). Solo enlaza al formulario de contacto (`?motivo=reglamento`).
- **Eliminado por duplicación:** sección "Otras condiciones" (términos/privacidad) y texto de contacto genérico.

## RF-105 — Términos y condiciones · COMPLETADO (sujeto a revisión jurídica)
- 12 → **8 secciones** con índice: identificación y alcance, condiciones de uso, uso permitido (incluye abuso del formulario), información y servicios externos, propiedad intelectual, participación en torneos, disponibilidad y modificaciones, contacto.
- **Eliminado por duplicación:** responsabilidades de participantes, conductas competitivas, trampas y sanciones (están en el reglamento), aviso de Riot completo (está en el footer), "independencia respecto de Riot" como sección aparte.
- Sin cláusulas de exención absoluta ("se ofrece tal como está" se quitó). Identificación de la organización marcada como pendiente.

## RF-106 — Política de privacidad · COMPLETADO (sujeta a revisión jurídica)
- 10 secciones con índice. Auditoría real del tratamiento: esquema (`app/api/setup`), ingesta, contacto, navegador.
- **Datos que NO se tratan en el sitio** (no se declaran como tales): correos de participantes, pagos, cuenta principal. Se indica que lo recogido fuera del sitio está pendiente de documentar.
- Tablas: datos/origen, finalidad/datos/base de licitud propuesta (marcada como pendiente de validación), público/privado. Terceros con enlaces a sus políticas: Riot, Twitch, Vercel, Neon, Resend. Transferencias internacionales: pendiente.
- Cookies/almacenamiento auditados: `localStorage` (favoritos), `sessionStorage` (caché de snapshots), reproductor de Twitch; sin cookies propias ni analítica (verificado por búsqueda de `document.cookie`, `cookies()`, `Set-Cookie`, analítica).
- Derechos: acceso, rectificación, supresión, oposición, portabilidad, bloqueo → `/contacto?motivo=privacidad`.

## RF-104 — Formulario de contacto · COMPLETADO (envío real deshabilitado hasta configurar Resend)
- Página `/contacto` (+ `?motivo=<id>` para preseleccionar). Campos: correo, motivo (9 opciones, lista cerrada), mensaje 10–2.000 con contador, casilla de privacidad con enlace. Sin nombre/teléfono/RUT/dirección/Riot ID.
- Estados: disponible, campos inválidos (mensajes por campo, `aria-invalid`, foco al primero), enviando (botón deshabilitado), enviado, error, no disponible, límite alcanzado, duplicado. Éxito solo si el servidor confirma que Resend aceptó.
- `GET/POST /api/contact` sin base de datos; Resend vía `fetch` (sin dependencias nuevas). Variables solo de servidor `CONTACT_ENABLED`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL`, `RESEND_API_KEY`.
- Seguridad: validación doble, lista cerrada, 8 KiB máx., solo JSON, control de `Origin`, anti-inyección de cabeceras, texto plano, honeypot, rate limit 5/10 min por IP, anti-duplicados 10 min + `Idempotency-Key`, errores genéricos, logs sin datos personales.
- Simulación: panel "Formulario de contacto" (éxito, error del proveedor, deshabilitado, límite). Nunca envía.
- E2E y build aislado fuerzan `CONTACT_ENABLED=false`.

## RF-108 — Enlaces de contacto · COMPLETADO
- Footer, reglamento, términos y privacidad → `/contacto` (con motivo cuando aplica). La navegación principal no tenía enlace de contacto. La sección `#contacto` de los términos se mantiene y enlaza al formulario (compatibilidad con enlaces antiguos).
- `ContactInfo` (canal `NEXT_PUBLIC_CONTACT_URL`) eliminado de la UI; `parseContactChannel` y sus pruebas se conservan marcados `@deprecated`.
- Pruebas: `tests/e2e/req-rf108-enlaces-contacto.spec.ts` (footer desde 6 páginas, enlaces de contenido, 4 páginas responden 200).

## RF-109 — Auditoría de API públicas · COMPLETADO
Clasificación de campos (rutas públicas `GET`):

| Ruta | Hallazgo | Clasificación | Acción |
|---|---|---|---|
| `/api/leaderboard` | `data.puuid` de cada participante | Innecesario (frontend no lo usa) | **Eliminado** |
| `/api/tournament-stats` | `puuid` en cada jugador | Innecesario | **Eliminado** |
| `/api/riot` | `puuid` | Innecesario | **Eliminado** |
| `/api/player` | `participants[].puuid` de los 10 jugadores (incluye ajenos al torneo) | Privado/innecesario (solo `key` de React) | **Eliminado**; claves por índice |
| `/api/participants/detail` | `participants_json` completo con PUUID de 10 jugadores | Privado/innecesario | **Eliminado** (`toTeamMembers`) |
| `/api/riot/live-games` | `players[].puuid` de 10 jugadores | Privado/innecesario | **Eliminado**; se identifica al participante por posición en el servidor |
| `/api/leaderboard`, `/api/challenges` | `competitionStatus`, `prizeEligible` | Público y necesario (RF-92) | Se mantiene; el detalle de sanciones nunca se expone |
| `/api/player/history` | `sync.lastError` (`puuid_unresolved`, …) | Interno y necesario (RF-75, se muestra traducido) | Se mantiene |
| `/api/player/history`, `/api/player` | Responden para participantes inactivos | Decisión pendiente | Documentado en `PENDIENTES_LEGALES.md` |
| Todas | IDs internos, correos, pagos, sanciones, credenciales, errores internos | No expuestos (verificado) | — |
| `/api/participants/detail`, `/api/player`, `/api/riot` | Errores en inglés | — | Traducidos (RF-110) |

- Tipos públicos: `PublicRiotPlayer`, `MatchTeamMember`; `LiveGamePlayer` sin PUUID. No se cambió SQL, esquema, emulador SQL ni datos almacenados (la ingesta sigue guardando el PUUID que necesita).
- Pruebas: `src/mock/server/publicPrivacy.test.ts` (20 rutas reales sobre la simulación: sin `puuid`, PUUID, IDs internos, motivos de sanción, claves privadas ni credenciales; y se conservan los campos usados), `app/api/riot/live-games/route.test.ts`. Se actualizaron 2 aserciones de `app/api/riot/route.test.ts` que fijaban el PUUID en la respuesta (cambio intencional).

## RF-110 — Textos en español · COMPLETADO
"Stats" → "Desafíos" (pestaña móvil); columna "Stats" del ranking → "Enlaces" (contiene Perfil y OP.GG: "Desafíos" no describía su contenido); "Consultando Riot API" → "Actualizando información"; "Offline" → "Desconectado"; "Stats & Elo" → "Estadísticas y Elo"; errores de API traducidos ("intentá" → "Inténtalo"). Se mantienen KDA, OTP, LP, SoloQ, Elo, Riot ID, Win rate, Top 5, Twitch. Los `Unauthorized` de rutas admin no son visibles y se dejaron (pruebas existentes).

## RF-111 — Fechas y horarios · COMPLETADO
- `formatEventRange`: "23 nov. 2026 – 30 nov. 2026, 23:59 h" (sin segundos; el intervalo `[START, END)` no cambia). Nuevos `formatCalendarLongDate` ("15 de enero de 2027") y `formatEventLongDateTime` ("15 de febrero de 2027, 23:59 h"), usados en el reglamento y en el correo de contacto.
- Resto de vistas (ranking, perfiles, desafíos, sincronización, sorteo) ya mostraban formatos sin segundos en America/Santiago: sin cambios. Se actualizaron 2 aserciones de `events.test.ts` y se agregaron pruebas.

## RF-112 — Explicación del pozo · COMPLETADO
- La nota de pozo estimado y el párrafo de reparto se movieron a un `InfoTooltip` ("Cómo se reparte el pozo"): 50 %, premios fijos, reparto equitativo, redondeo y estado estimado/confirmado. Se mantienen pozo total, pagos/participantes, tabla por categoría e insignia.
- **Bug corregido en `InfoTooltip` (RF-91):** tras abrir con el mouse, Escape cerraba y al devolver el foco al botón se volvía a abrir. Prueba de regresión incluida.
- Fórmula y montos sin cambios.

## RF-113 — Datos simulados en la DEMO · COMPLETADO (parte DEMO pendiente de integración)
- `src/components/DataSourceNotice` (`SimulatedStatsNotice`, `RealStreamNotice`) y `src/constants/dataSource.ts` con ambos indicadores en `false` literal. Ubicados en el perfil y sobre el reproductor de Inicio. Sin datos de ningún streamer ni lógica DEMO.
- Pendiente de integración DEMO: activarlos con `DEMO_MODE` y bloquear `/api/contact` (ver `INTEGRACION_DEMO_CICLO4.md`).

## RF-107 — Coherencia y revisión visual · COMPLETADO
- `LegalPage` reutilizado con índice de navegación opcional (`toc`), `LegalPending`, tablas compactas en móvil, listas a dos columnas en escritorio. `/contacto` usa el mismo banner. Funciones separadas: reglamento (reglas), contacto (formulario), términos (uso), privacidad (datos), con enlaces cruzados mínimos.
- Prueba en 6 resoluciones (1920×1080, 1440×900, 1280×720, 768×1024, 390×844, 360×800) sin desbordamiento horizontal: `evidencias/capturas/RF-107/desktop/`.

## Decisiones tomadas (ciclo 4)
- Aviso de Riot: original siempre visible y compacto (no desplegable) por la exigencia "readily visible".
- Columna "Stats" → "Enlaces" en vez de "Desafíos" (describe su contenido).
- Selector nativo `<select>` para el motivo (combobox accesible sin dependencias). La captura "combobox desplegado" muestra la lista expandida con `size` solo para la evidencia (la lista nativa no se puede capturar en headless).
- Honeypot relleno responde "enviado" sin enviar (no revela la trampa al bot).
- `.env.example` no se modificó (restricción del ciclo); las variables están documentadas.
- Disponibilidad del formulario consultada con `GET /api/contact` (React Query) para que la página no dependa de la configuración en build.

## Incidencias corregidas durante la validación
1. `app/api/riot/route.test.ts` fijaba el texto inglés del 429. Se actualizó la aserción al nuevo mensaje (RF-110).
2. `tests/e2e/req-rf66-categorias-premios.spec.ts` (bloque RF-71) detectó que la reescritura del reglamento había omitido tres conductas **ya confirmadas**: coordinar resultados, abandonar partidas y sabotear al equipo, además del alcance "dentro y fuera del juego". **Se restauraron en el reglamento.** Las aserciones se adaptaron a la nueva redacción, comprobando las mismas reglas sin quitar ninguna.

# Informe final — Ciclo 4

## Estado de los 12 requerimientos

| ID | Estado |
|---|---|
| RF-102 Footer | COMPLETADO |
| RF-103 Reglamento | COMPLETADO (decisiones administrativas pendientes, sin inventar) |
| RF-104 Contacto | COMPLETADO (envío real deshabilitado hasta configurar Resend) |
| RF-105 Términos | COMPLETADO (sujeto a revisión jurídica) |
| RF-106 Privacidad | COMPLETADO (sujeto a revisión jurídica) |
| RF-107 Coherencia visual | COMPLETADO |
| RF-108 Enlaces de contacto | COMPLETADO |
| RF-109 Auditoría de API | COMPLETADO |
| RF-110 Textos en español | COMPLETADO |
| RF-111 Fechas | COMPLETADO |
| RF-112 Pozo | COMPLETADO |
| RF-113 DEMO | COMPLETADO en develop (activación pendiente de integración DEMO) |

## Nuevas páginas y rutas
- Página: `/contacto`. Ruta API: `GET/POST /api/contact`.
- Variables nuevas (solo servidor): `CONTACT_ENABLED`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL`, `RESEND_API_KEY`.

## Validación final (2026-12-08)

| Comando | Resultado |
|---|---|
| `pnpm typecheck` | OK |
| `pnpm lint` / `pnpm lint:e2e` | OK, sin advertencias |
| `pnpm test` | **512/512** en 83 archivos (antes del ciclo: 451 en 76; +61 pruebas: 58 en 7 archivos nuevos y 3 en archivos existentes) |
| `pnpm build:isolated` | OK. `/contacto` 121 kB First Load JS; `/reglamento` 107 kB |
| `pnpm mock:check-bundle` | OK (89 archivos, sin rastros del modo simulación) |
| `pnpm test:e2e` | **127 pasaron, 0 fallaron, 13 omitidas** (12 previas: `@db` sin base exclusiva y pruebas solo de escritorio; 1 nueva: capturas en 6 resoluciones, solo desde el proyecto de escritorio) |
| `pnpm test:e2e:mock` | 45 pasaron, 7 omitidas (previas), 0 fallaron |
| `pnpm audit --prod` | Sin vulnerabilidades conocidas |

## Evidencias
`evidencias/capturas/`:
- `RF-102`: footer anterior y nuevo.
- `RF-103`, `RF-105`, `RF-106`: estado anterior y nuevo de cada página.
- `RF-104`: disponible, combobox desplegado, errores, enviado, error del proveedor, límite, duplicado, no disponible y servicio deshabilitado.
- `RF-107`: 4 páginas × 6 resoluciones.
- `RF-108`, `RF-110`, `RF-111` (periodo sin segundos), `RF-112` (tooltip del pozo).

Todas en desktop y mobile, salvo `RF-107` (solo escritorio, que recorre las 6 resoluciones). Reporte: `evidencias/playwright-report/index.html`.

## Confirmaciones
- **Sin correos reales:** ninguna prueba alcanzó Resend. Unitarias con `fetch` simulado; E2E con respuestas simuladas en el navegador y servidor con `CONTACT_ENABLED=false`; la simulación nunca envía. No se crearon cuentas ni credenciales.
- **Sin acceso a bases de datos:** E2E contra host `.invalid` (los `NeonDbError` del log del servidor de pruebas son esperados y confirman el bloqueo); simulación con emulador en memoria. Sin migraciones.
- **Sin cambios en** `.env*` (incluido `.env.example`), `.claude/settings*`, cálculos o categorías de premios, fechas oficiales, esquema ni datos.
- **Git:** sin commits, push, merge, PR ni despliegues. Cambios sin commit en `feature/legal-y-contacto`. No se tocó `main` ni `feature/sologae-demo`.
- **Servidores:** no queda ninguno iniciado por este ciclo (puertos 3100, 3101 y 3111 libres al cierre).

## Revisión manual sugerida (`pnpm dev:mock` → http://localhost:3101)
1. Footer y las 4 páginas informativas (índice, tablas, enlaces cruzados).
2. `/contacto`. Panel → *Formulario de contacto*: probar éxito, error, deshabilitado y límite. Enviar dos veces el mismo mensaje debe dar "duplicado".
3. `/stats`: ⓘ junto a "Distribución de premios" (mouse, Tab, toque, Escape).
4. Inicio: periodo "…, 23:59 h". En móvil, la pestaña dice "Desafíos".

---

# Ciclo 5 — Reglamento definitivo, asignación de premios y Modo Cine (RF-114 … RF-132)

Fecha: 2026-12-08 · Rama: `feature/legal-y-contacto` (sin commit, push, merge ni despliegue).
Sin acceso a bases de datos reales, sin migraciones, sin cambios en `.env*` ni en Vercel, sin correos,
pagos ni sorteos reales, sin llamadas reales a Twitch o Riot en las pruebas.

## RF-115 — Fechas oficiales · COMPLETADO
- `OFFICIAL_EVENT_PERIOD` en `src/constants/edition.ts`: 15-ene-2027 00:00 → 16-feb-2027 00:00 exclusivo, America/Santiago, 32 días.
- Valores para Vercel documentados en `docs/CONFIGURAR_EDICION.md` (no aplicados).
- Pruebas: `src/constants/officialPeriod.test.ts` (límites, 32 días, último día mostrado 15-feb).

## RF-123 — Suspensiones · COMPLETADO
- Filtro centralizado puro `src/lib/suspensions.ts` (periodos múltiples y superpuestos, `[inicio, fin)`); carga tolerante en `src/lib/suspensionsServer.ts` (sin la tabla → no excluye nada).
- Aplicado en `validTournamentMatches` (desafíos) y en los totales del ranking (`app/api/leaderboard/route.ts`).
- No borra partidas; rango y LP siguen siendo los de Riot. Sin migración (usa `participant_sanctions` existente).
- Las vistas informativas (perfil, estadísticas, predicción, histórico, rol y últimas 10 del ranking) siguen mostrando todo lo jugado: no se tocaron componentes ni rutas de perfil. Las pruebas de consistencia lo verifican explícitamente.

## RF-116 — Especialista · COMPLETADO
- `SPECIALIST_MIN_CHAMPION_GAMES = 50`; se evalúan todos los campeones; sin remakes ni partidas suspendidas.
- `/api/challenges` agrega `specialistMinGames` y `specialistPending` (campeón, partidas, victorias, faltan N).
- Desafíos muestra campeón, PJ, V y WR, más la lista desplegable de quienes aún no llegan.
- Pruebas de 49/50/51 y de "más de 50 en total pero menos de 50 por campeón" (unitarias y sobre datos simulados).

## RF-120 — Desempate del Campeón · COMPLETADO
- `compareChampion`: rango → división → LP → win rate exacto (producto cruzado, sin redondeo) → victorias.
- Empate persistente: `pending_resolution`; la resolución se registra con `recordAdministrativeResolution` (`scripts/admin/draw-record.mjs`, tabla `prize_draws`, categoría `champion`, inmutable). Nunca alfabético ni por ID.
- El ranking aplica el mismo orden ante igualdad de rango y LP.

## RF-117 / RF-118 — Asignación centralizada · COMPLETADO
- Única función pura `allocatePrizes` en `src/lib/prizeAllocation.ts`, usada por la UI mediante `usePrizeAllocation`.
- Orden: Campeón → Racha/OTP/KDA (acumulables) → El Constante → Perseverancia; un ganador compartido cuenta como ganador.
- Estados: no iniciado, provisional, definitivo, compartido, pendiente de resolución, bloqueado (por un empate anterior que puede cambiar el resultado) y sin ganador. Un empate pendiente solo bloquea las etapas que realmente cambian según cómo se resuelva (se evalúa cada hipótesis).
- La UI distingue líder estadístico y ganador, y muestra el motivo de exclusión ("Ganó Campeón general").

## RF-119 / RF-121 — Montos · COMPLETADO
- `computeFinalAmounts`: redistribución solo al cierre y sin pendientes; Racha/OTP/KDA con ganador → si no, Campeón → si no, pozo pendiente. Pesos enteros, determinista, suma exacta.
- Premio compartido: se divide el monto final (después de redistribuir) con `splitEvenly`.
- Prueba del ejemplo obligatorio: 20 pagos → 150k/40k/40k/40k/15k/15k; sin ganador en Perseverancia → 150k/45k/45k/45k/0/15k.

## RF-122 — El Constante y Perseverancia · COMPLETADO
- El Constante: sorteo sobre los candidatos definitivos (después de exclusiones); un sorteo registrado con otro conjunto se rechaza y se avisa.
- Perseverancia: excluye a todos los ganadores; desempates última semana → total; si persiste, resolución administrativa (`perseverance`); < 2 elegibles → sin ganador.

## RF-126 — Escenarios simulados · COMPLETADO
- 5 perfiles nuevos con generador aleatorio propio (los 20 anteriores quedan idénticos, verificado por hash): OTP 49/50/51, Variado 130 y Suspensión Múltiple (3 suspensiones, 2 superpuestas).
- Escenarios nuevos del panel: límites exactos del periodo (inicio, último minuto, fin exclusivo) y "Asignación de premios".
- Casos de asignación que requieren combinaciones específicas (campeón líder en otras categorías, triple ganador, premio compartido, exclusiones, empates del Campeón y de Perseverancia, sin ganador, pozo estimado/confirmado) se cubren con pruebas unitarias sobre las funciones reales (`src/lib/prizeAllocation.test.ts`), sin duplicar cálculos.
- `src/mock/server/sql.ts` actualizado (`registros-premios`, `suspensiones`).

## RF-132 — Modo Cine · COMPLETADO
- Botón "Modo Cine" (icono expandir) arriba a la derecha; "Modo Normal" (icono contraer) abajo a la derecha. En tableta y móvil el botón va en su propia fila para no tapar el video.
- Un único iframe: solo cambia la clase CSS; sin volver a montar ni consultas extra (verificado en E2E con una marca en el elemento y contando solicitudes).
- Sin streams o en error: sin botones; si termina el último stream, vuelve al modo normal. Foco al botón opuesto al cambiar.
- E2E con 1/2/3/6 streams, teclado, fin de stream, error y sin desbordamiento; capturas desktop y mobile.

## RF-114 / RF-124 / RF-125 — Reglamento · COMPLETADO
- Reglamento definitivo (11 secciones): cuentas, Elo, cuenta principal, inscripción por Google Forms, pagos (transferencia/PayPal), devoluciones, partidas suspendidas, asignación, redistribución, premios compartidos y desempates. Sin datos bancarios.
- Eliminadas las contradicciones ("ni jugar un mínimo de partidas", "cuando la organización lo solicite") y la sección "Decisiones pendientes".
- Sin recuadros de "pendiente" en reglamento, términos ni privacidad. Se mantienen los avisos legítimos: contacto deshabilitado, elegibilidad provisional, sorteo pendiente y empates reales.

## RF-127 / RF-128 — Términos y privacidad · COMPLETADO
- Términos en 6 secciones; organizador persona natural, sin inventar identidad.
- Privacidad breve (7 secciones) con las decisiones confirmadas y los 7 proveedores; sin afirmaciones de cumplimiento.

## RF-129 / RF-130 — Documentación · COMPLETADO
- `docs/RETENCION_HISTORICA.md` (solo estrategia futura).
- `docs/PENDIENTES_LEGALES.md` reescrito (solo pendientes reales + situación de Riot) y `docs/DECISIONES_PENDIENTES_ORGANIZACION.md` con el estado de cada punto.

## Decisiones tomadas (ciclo 5)
1. La asignación se ejecuta en el cliente porque el rango solo llega desde `/api/leaderboard` (Riot); los componentes no deciden ganadores por su cuenta.
2. Las resoluciones administrativas reutilizan `prize_draws` (categorías `champion` y `perseverance`): sin migración. Se registran a mano al cierre.
3. Las partidas suspendidas se excluyen de lo competitivo (desafíos, totales del ranking, premios), no de las vistas informativas ni del perfil (fuera de alcance).
4. Corrección mínima de compatibilidad en `PlayerChallengeProgress` (progreso en desafíos del perfil): si no hay campeón con 50 partidas muestra "faltan N" en vez de "Sin partidas". Sin cambios de diseño.
5. El fixture E2E (5 participantes) hace que, por RF-118, Perseverancia quede sin ganador y El Constante cambie de ganador: se actualizaron esas expectativas y el empate de El Constante se prueba con dos participantes no ganadores.

## Pruebas modificadas (sin eliminar cobertura)
- `req-rf66-categorias-premios`, `req-multirregion-premios-historial`, `req-rf103-paginas-informativas`, `req-rf89-modo-simulacion` (20 → 25 perfiles), `leaderboardQueries.test.ts` y `statsConsistency.test.ts` (descuento de partidas suspendidas), `generate.test.ts` (volúmenes), `mockRoutes.test.ts`, `challenges.test.ts` y `route.test.ts` de desafíos (regla de 50 partidas).

# Informe final — Ciclo 5

| Validación | Resultado |
|---|---|
| `pnpm typecheck` | OK |
| `pnpm lint` | OK, sin advertencias |
| `pnpm lint:e2e` | OK, sin advertencias |
| `pnpm test` | 86 archivos, 550/550 pruebas |
| `pnpm build:isolated` | OK |
| `pnpm mock:check-bundle` | OK (89 archivos públicos sin rastros del modo simulación) |
| `pnpm test:e2e` | 149 pasaron, 13 omitidas por diseño, 0 fallidas |
| `pnpm test:e2e:mock` | 45 pasaron, 7 omitidas por diseño, 0 fallidas (tras 1 corrección: conteo 20 → 25 perfiles) |
| `pnpm audit --prod` | Sin vulnerabilidades conocidas |

- Migraciones: ninguna creada ni ejecutada.
- Evidencias: `evidencias/capturas/RF-114`, `RF-122`, `RF-132`, `RF-66`, `RF-70`, `RF-19`, `RF-103`, `RF-105`, `RF-106` (desktop y mobile).
- Configuración manual pendiente: fechas en Vercel, Resend, pagos confirmados, migraciones de producción (con autorización).
- Bloqueos: ninguno.
- Sin funcionalidades de usuarios, autenticación ni perfiles históricos; sin acceso a producción.
- Servidores: ninguno iniciado por este ciclo queda en ejecución. Revisión: `pnpm dev:mock` → http://localhost:3101.
# RF-101 — Despliegue temporal en modo DEMO · COMPLETADO (despliegue pendiente)

> 2026-12-07. Guía de uso, Vercel, comprobación y desactivación: `docs/MODO_DEMO.md`.

## Implementación (mínima, sin dependencias nuevas)

- **Activación:** `isDemoMode()` en `src/mock/guard.ts`, solo `DEMO_MODE=true` del servidor. `isMockDataEnabled()` = simulación local **o** DEMO. Las restricciones de `pnpm dev:mock` no cambian: el panel, la API `/api/mock/*`, el reproductor simulado y el reloj ajustable siguen exigiendo `next dev` + `SOLOGAE_MOCK=1`.
- **Datos:** mismo emulador SQL (`src/mock/server/sql.ts`) y mismos JSON. `src/lib/db.ts` e `instrumentation.ts` los activan también en DEMO, sin alternativa a Neon. Las rutas, los componentes y los cálculos son los reales.
- **Flyypy** (`src/mock/demo.ts`, `applyDemoOverrides`): adapta a Racha Dorada (p04, LAS, 260 partidas, con stream).
  - Alias, Riot ID `Flyypy#6969`, LA2 y canal `flyypy`, también en las listas de jugadores de las partidas.
  - El resto queda sin canal (se conserva el marcador `RETIRADO`) y no hay streams ficticios.
  - Los JSON no se modifican.
- **Reloj determinista:** día 20 del torneo a la hora actual de Chile (`demoClockOffset`). Es el mismo en servidor (por `simNow`) y en navegador (script previo a la hidratación), sin estado compartido entre instancias. El vencimiento de la caché del servidor usa ahora el reloj real.
- **Twitch** (`fetchInterceptor`: `demoTwitchAllowed`): solo el token y `helix/streams` / `helix/users` de `flyypy` salen a la red. Riot se responde con datos ficticios y el resto se bloquea.
  - `/api/twitch/live` en DEMO: si Helix no responde o no hay credenciales, devuelve `status: "unverified"` con el canal de flyypy.
  - La hora de inicio real del stream se traslada al reloj de la demo.
  - Inicio muestra "Canal de Twitch · estado no verificado" sin espectadores, y la barra no lo cuenta como en directo.
- **Bloqueos** (`src/lib/demoGuard.ts` + `middleware.ts`):
  - 403 para setup, snapshot, ingesta/cron, depuración, `/api/admin/*` y cualquier escritura;
  - 404 para `/admin/*` y `/api/mock/*`.
- **Visual** (`app/layout.tsx`): indicador `DemoBadge` "DEMO · Datos de prueba", `robots: noindex`; sin panel.
- **Build** (`next.config.ts`, solo con `DEMO_MODE=true`):
  - periodo, nombre y pagos del torneo ficticio en `NEXT_PUBLIC_*`, sin tocar las variables oficiales;
  - inclusión de `mocks/data/*.json` en las funciones;
  - `X-Robots-Tag`.
  - Sin DEMO: exclusión explícita de `mocks/**` del artefacto del servidor. El trazado ya los incluía por la lectura del modo simulación, aunque nunca se servían. La exclusión de Next no actúa con rutas de Windows; la lógica se verificó con rutas Linux, que son las del build de Vercel.
- **Local:** `pnpm demo:build` / `pnpm demo:start` (`scripts/demo-local.mjs`). Carpeta `.next-demo/`, puerto 3102, Neon y Riot inertes, sin modificar `.env*`.

## Validación

| Verificación | Resultado |
|---|---|
| `pnpm typecheck` / `lint` / `lint:e2e` | 0 errores |
| `pnpm test` | **464 aprobadas / 79 archivos** (+13: `src/mock/demo.test.ts`, `src/lib/demoGuard.test.ts`, `src/mock/server/demoRoutes.test.ts`) |
| Build DEMO (`pnpm demo:build`) | OK; los 8 JSON quedan en las 23 funciones de API; nada en `public/` ni en `.next-demo/static` |
| Build normal (`pnpm build:isolated`) + `mock:check-bundle` | OK; sin rastros de la simulación en el código público |
| `pnpm test:e2e:demo` (nuevo, headless, 1 worker, sin internet en el navegador) | **6 aprobadas** (escritorio + móvil) |
| `pnpm test:e2e` / `pnpm test:e2e:mock` (regresión) | 71 aprobadas · 11 omitidas / 45 aprobadas · 7 omitidas |
| `pnpm audit --prod` | 0 vulnerabilidades |

**Comprobaciones específicas:**

- **Aislamiento de Neon:** con `DEMO_MODE=true` y un `DATABASE_URL` ficticio, `neon()` nunca se llama.
- **Aislamiento de Riot:** ninguna solicitud llega a la red al recorrer ranking, desafíos y perfil.
- **Bloqueos:** 403 en setup, snapshot, ingesta, depuración, importador, simulador (POST) y POST público; 404 en `/admin/importar-participantes`, `/api/mock/state` y `/mocks/data/participants.json`.
- **Reproductor:** `player.twitch.tv`, `channel=flyypy`, `muted=true`, `autoplay=true`, `parent=localhost`, proporción 16:9, un único canal en la lista.
- **Twitch real:** con las credenciales de `.env.local`, el servidor DEMO local consultó solo `flyypy` en Helix y recibió su estado real (estaba en directo durante la prueba).
- **Evidencias:** `evidencias/capturas/RF-101/{desktop,mobile}/` (inicio, ranking, desafíos, perfil de Flyypy).

## Decisiones tomadas

- Participante adaptado: Racha Dorada (LAS, con stream y muchas partidas), que encabeza Mejor Racha en la demo.
- Día mostrado: 20 de 32, avanzando con la hora real de Chile. Cada medianoche vuelve al inicio del día 20.
- Nombre del evento en la DEMO: "SoloGae 2 · Demo". Pozo con los 16 pagos confirmados ficticios.
- Se recomienda un proyecto de Vercel aparte para no tocar las variables de producción.

## Limitaciones

- Una URL de Twitch con otro `parent` no se puede probar sin desplegar: queda en la checklist de `docs/MODO_DEMO.md` (punto 4).
- El despliegue, el commit y el push no se realizaron.
- Sin migraciones; no se modificaron `.env*`; no se probó contra bases reales.

# Ciclo 7 — Automatización y estabilidad operativa · APROBADO (20-dic-2026)

- Aprobado por la organización: congelamiento del pozo validado manualmente; lease, recuperación y línea base validados con pruebas automatizadas. Configuración y validación productiva: Ciclo 9.


- Rama `feature/speedrun`, sin commit. Requerimientos RF-C7-01…11 implementados (Worker `sologae-scheduler`,
  `/api/jobs/{ingest,snapshot,status}`, lease atómico, capturas por franja, línea base, pozo congelado, cliente de
  Riot configurable, alertas por Resend, scripts administrativos, migraciones `2027-01-c7-*.sql`).
- Informe completo (archivos, validación con números, pruebas modificadas, decisiones y riesgos): `docs/CYCLE_7_REPORT.md`.
- Validación manual: `docs/CYCLE_7_VALIDACION_MANUAL.md`. Activación: `docs/CLOUDFLARE_SCHEDULER.md` §10.
- Pendiente: `pnpm test:db` (sin `E2E_DATABASE_URL`), Riot real y las acciones manuales de la organización.

---

## Ciclo 9 — Observaciones de preproducción OBS-05 / OBS-06 / OBS-07 (21-12-2026)

**Estado:** OBS-05 COMPLETADO · OBS-06 DIAGNOSTICADO (sin defecto) · OBS-07 COMPLETADO. Pendiente: integración y despliegue por la organización.

- **OBS-05 (objetos):** `getItemImageUrl` pedía `img/item/<id>.svg`; Data Dragon responde 403 a esa extensión. Corregido a `.png`. Los 117 ID distintos guardados en Neon responden 200 en 16.20.1, así que no hace falta cambiar la versión. Nuevo `ItemSlots`: separa un espacio vacío (id 0), una imagen que no cargó (borde discontinuo con "?" y el id) y el accesorio. El accesorio (`item6`) solo llega desde `/api/player`; Neon no tiene esa columna. No se consultó Riot ni se volvieron a descargar partidas.
- **OBS-06 (snapshots):** los datos reales de preproducción son coherentes (ver informe entregado). Tres participantes repiten LP el 21 porque no jugaron después de sus últimas partidas del 20 (Diego 23:21, Flyypy 23:10, Meeex 22:30). Camión de Fletes sí jugó a las 00:59 del 21 y su LP cambió de 94 a 66. No se modificó el código.
- **OBS-07 (historial):** la tarjeta "Últimas partidas" se mostraba en todas las pestañas, con 5 partidas tomadas de Riot (`count=5`), y la pestaña Historial no tenía contenido propio. Se agregó `GET /api/player/matches`, que lee solo Neon y pagina con offset/limit (10 por defecto, máximo 20) junto con el total. También se agregaron `usePlayerMatchesQuery` (consulta infinita), `MatchHistory` (botón "Cargar más partidas" y contador "N de M") y `MatchCard`, extraído del perfil y reutilizado. La deduplicación se hace por `matchId`.
- **Validaciones:** `pnpm typecheck` OK; `pnpm lint` y `pnpm lint:e2e` sin advertencias; Vitest focalizado con 6 archivos y 20 pruebas OK; E2E `req-c9-obs-historial-objetos.spec.ts` 4/4 OK (escritorio y móvil). No se ejecutaron `pnpm build` ni las suites completas, por indicación del ciclo.

### OBS-06 (ampliación): evolución de rango cada 30 min (21-12-2026)

- Se reutilizan las capturas de `rank_snapshot_captures`, que el snapshot programado ya guarda a los :00 y :30. No hay consultas a Riot, migraciones ni cambios en Cloudflare.
- Nuevo `GET /api/snapshots/intraday?hours=24|48`, de solo lectura. La caché se renueva con cada franja (120 s en servidor, 60 s en CDN). Si la tabla no existe, responde vacío.
- `RankChart` tiene ahora un selector "Diario / Cada 30 min · 24 h / 48 h". La vista diaria no cambia: un punto por día con el valor de cierre.
- El eje Y se ajusta a los datos y marca cada división ("Esm III … Dia IV"). Las franjas sin captura quedan como hueco, sin interpolar.
- El gráfico se refresca cada 5 min solo mientras la pestaña está visible (diario e intradía).
- Validaciones:
  - `pnpm typecheck` y `pnpm lint` OK.
  - Vitest de RankChart y snapshots: 4 archivos, 13 pruebas OK.
  - E2E `req-c9-evolucion-30min.spec.ts`: 2/2 OK.
  - Con datos reales de preproducción: 48 puntos por jugador en 24 h y 51 en 48 h (desde el 20/12 a las 15:30).
- La captura de las 16:30 del 21/12 confirma que el snapshot sigue funcionando después del despliegue de OBS-05 y OBS-07.

### OBS-06 (ampliación): gráfico de evolución de rango del perfil (21-12-2026)

- `PlayerProfile/TrendChart` usa las mismas fuentes y criterios que el gráfico de Ranking, filtrados al jugador del perfil.
- Se agregó el selector "Diario / 24 h / 48 h", que reutiliza `/api/snapshots/intraday`. No hay endpoints nuevos ni consultas a Riot.
- El eje Y ahora marca cada división (antes mostraba el puntaje crudo) y el tooltip muestra rango, división y LP.
- El indicador muestra la variación en LP del periodo visible (`formatRankDelta`); antes era un porcentaje sobre el puntaje.
- El gráfico se refresca cada 5 min, tanto la vista diaria como la de 30 min.
- Con un solo registro diario, el mensaje sigue empezando por "Solo hay un registro diario de rango" y ahora sugiere la vista de 24 h.
- Validaciones:
  - `pnpm typecheck`, `pnpm lint` y `pnpm lint:e2e` OK.
  - Vitest de RankChart y snapshots: 14/14 OK.
  - E2E `req-c9-evolucion-30min.spec.ts` y `req-rf63-historial-cinco-dias.spec.ts` (regresión): 8/8 OK.

---

## Ciclo 9 — Inicio como dashboard competitivo (REQ-RF-C9-08, 21-12-2026)

**Estado:** COMPLETADO (pendiente de integración por la organización).

- Nueva distribución:
  - Fila 1: Ranking actual (55 %) y Streams en directo (45 %).
  - Fila 2: Últimas partidas y Jugadores destacados (2×2).
  - Fila 3: Pozo, Periodo con cuenta regresiva y Predicción, en tres tarjetas de igual ancho.
  - En móvil se apila en ese mismo orden.
- Se reutilizan los bloques y componentes existentes (`HomeStreams`, `Countdown` y las tarjetas de resumen) sin cambiar datos, enlaces ni lógica. `HomeStreams` no se modificó: Twitch, Kick y YouTube, el selector, el audio y el Modo Cine hacia Multistream siguen igual.
- Streams:
  - La tarjeta tiene encabezado e indicador ("Sin directos" / "En directo · N" / "Canales · N" en DEMO).
  - El estado vacío es compacto y el reproductor mantiene la proporción 16:9.
  - El diseño se adapta al ancho del panel mediante container queries.
  - El botón "Expandir ⤢" lleva el panel al ancho completo y "Volver a la vista normal" lo restaura. Solo aparece con transmisiones y en escritorio.
- Ranking:
  - Título más grande y filas más altas.
  - Encabezados V/D (con `abbr`).
  - Mensaje cuando no hay participantes.
  - Enlace "Ver ranking →".
- Pruebas actualizadas por el reordenamiento:
  - `app/page.test.tsx`: mock de `useTwitchLiveQuery` y encabezado de la tarjeta de streams.
  - RF-111 (`req-rf110-presentacion.spec.ts`): ahora localiza la tarjeta del periodo con `data-testid`.
- Validaciones:
  - `pnpm typecheck`, `pnpm lint` y `pnpm lint:e2e` OK.
  - Vitest de Inicio y HomeStreams: 13/13.
  - E2E del nuevo `req-c9-inicio-dashboard.spec.ts` más las regresiones de Inicio (RF-73, RF-132, RF-28 responsive de 1920 a 360 px, RF-110/111, C8 Multistream, C7 pozo): 86/86.
  - DEMO (`demo:build` y `test:e2e:demo`): build OK y 6/6.

---

## Ciclo 10 — RF-01 a RF-09 (2026-12-27)

Nueve requerimientos COMPLETADOS, un commit local por requerimiento sobre `0b973bb`. Sin migraciones, push ni despliegues.
Validación: tipos, lint, build aislado, 267 E2E y 59 E2E de simulación correctos; Vitest 867/868 (la falla de `jobs.test.ts` es anterior al ciclo).
Detalle, decisiones, riesgos y reversión: `docs/CYCLE_10_REPORT.md`.
