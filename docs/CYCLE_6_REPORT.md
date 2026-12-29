# Ciclo 6 — Informe final

> 2026-12-19 · rama `feature/ciclo-6-reglamento-premios` (desde `desarrollo` `9454f23`).
> **Sin commit, push, fusión, migraciones ejecutadas ni despliegue.** El ciclo 7 no se inició.
> Documentos relacionados:
> - `docs/CYCLE_6_PLAN.md` (decisiones D1–D12 aprobadas, §6)
> - `docs/CYCLE_6_VALIDACION_MANUAL.md`
> - `docs/CIERRE_TORNEO.md` (procedimiento de cierre)

## 1. Funcionalidades implementadas

| ID | Resultado |
|---|---|
| RF-C6-01 | Perseverancia eliminada de categorías, asignación, `/stats`, perfil, reglamento, resoluciones y simulación |
| RF-C6-02 | Top 2 ($30.000). Desempates del campeón; si un participante no es elegible, el premio pasa al siguiente (D5). Un empate persistente se resuelve con `prize_draws` `runner_up` |
| RF-C6-03 | Especialista sin mínimo de partidas; requiere al menos una victoria |
| RF-C6-04 | Mejor KDA desde 100 partidas válidas |
| RF-C6-05 | El Constante: único ganador, $15.000, excluye **solo** al Top 1 y al Top 2 (D7). Los ganadores de Racha, OTP y KDA pueden ganarlo. Se mantienen las 3 partidas por día y el sorteo |
| RF-C6-06 | Acumulación como exclusiones explícitas, independiente del orden |
| RF-C6-07 | Distribución 50 % / $30.000 / $15.000 / tercios. **Pozo insuficiente (D3):** el campeón conserva el 50 % y el saldo se asigna por prioridad Top 2 → El Constante → tercios; sin negativos y con suma exacta. El sitio marca "Reducido por pozo insuficiente (de $X)" y "$0 por pozo insuficiente" |
| RF-C6-08 | Desempates confirmados sin cambios (D4, D5, D6) |
| RF-C6-08 / D8 | Un monto sin ganador pasa a Racha, OTP y KDA con ganador. **El campeón conserva el 50 %** (ya no recibe redistribución). Si ninguna tiene ganador, el monto queda **pendiente de la organización**. Montos por categoría con estado `assigned`, `redistributed`, `pending_resolution` o `provisional`; totales "Asignado / Pendiente" en `/stats` |
| RF-C6-09/10 | `/stats` con seis categorías, marcas de premio reducido y aviso del cierre. Inicio usa el cálculo central y, con el cierre aprobado, el pozo que quedó fijado |
| RF-C6-11/12/13 | Reglamento: cuentas, DuoQ y cuenta fija. **Sin invitados gratuitos** (decisión del 19-dic que reemplaza D9): todo participante confirmado aporta $15.000 al pozo |
| **RF-C6-14** | **Congelamiento del ranking (D1-B).** Captura por participante después de su última partida iniciada dentro del periodo, en dos lecturas idénticas separadas por al menos 10 minutos (espera también 10 minutos tras su última partida). Una partida en curso iniciada antes del cierre se espera; una partida de SoloQ iniciada después del cierre envía el caso a revisión administrativa. Las capturas definitivas nunca se sobrescriben. Con la captura completa, el ranking usa ese rango sin consultar Riot. Antes de eso, después del fin, los resultados se muestran como provisionales |
| **RF-C6-14 (D2-A)** | **Procedimiento manual:** `/api/admin/closure` protegido con `ADMIN_CLOSURE_SECRET` (exclusivo, ≥ 32 caracteres; falla cerrado). Acciones capture, resolve (exige evidencia), preview y approve (exige `confirm` y responsable). Es idempotente y se puede reanudar si se corta por tiempo |
| **RF-C6-15** | **Cálculo definitivo en el servidor.** Al aprobar se calculan ganadores y montos con las mismas funciones de la interfaz. Ranking, estadísticas, ganadores, montos asignados y pendientes se guardan en `tournament_results` con una huella SHA-256. Desde ahí `/api/leaderboard` y `/api/challenges` sirven esos datos congelados. La aprobación se rechaza si falta capturar a alguien o si hay empates pendientes; repetirla devuelve lo ya aprobado |
| RF-C6-16 | Simulación: escenario «Cierre pendiente», sección «Cierre del torneo» en el panel (misma lógica que el endpoint, en memoria) y escenarios "Finalizado" con el rango ya capturado |
| Reglamento | §4 «Cierre del torneo» (D1, incluida la prohibición de jugar tras el cierre); §5 «Pozo insuficiente» con un ejemplo de 5 pagos; reglas sin ganador según D8; Top 2 "sube el siguiente"; El Constante según D7 |
| `demoRoutes.test.ts` | La cantidad esperada se deriva del dataset (25 participantes activos), en lugar del 20 fijo que quedó desfasado al fusionar la DEMO con los perfiles del ciclo 5 |

## 2. Pruebas

| Validación | Auditoría inicial | **Final del ciclo 6** |
|---|---|---|
| `pnpm typecheck` | OK | **OK** |
| `pnpm lint` / `lint:e2e` | OK | **OK / OK** |
| `pnpm test` | 550/550 | **596/596** (93 archivos) |
| `pnpm exec playwright test` | 149 / 13 omitidas | **159 aprobadas / 13 omitidas / 0 fallidas** (6,6 min) |
| `pnpm test:e2e:mock` | — | **49 aprobadas / 7 omitidas / 0 fallidas** (6,4 min) |
| `pnpm build:isolated` | OK | **OK**. First Load: `/` 126 kB, `/ranking` 128 kB, `/stats` 139 kB, `/reglamento` 107 kB; compartido 104 kB |
| `pnpm mock:check-bundle` (tras build de producción) | — | **OK** (91 archivos, sin rastros del simulador) |
| `pnpm test:db` | No verificable | **PENDIENTE**: sin rama Neon aislada (D11). No se cuenta como aprobada |
| `pnpm test:e2e:demo` | — | No ejecutada (DEMO sin cambios, D10) |

**Pruebas nuevas:**

| Archivo | Pruebas | Qué cubre |
|---|---|---|
| `capture.test.ts` | 12 | Reglas de captura |
| `riot.test.ts` | 3 | Lectura en Riot |
| `closureFlow.test.ts` | 5 | Flujo completo en simulación: inmutabilidad, revisión con evidencia, empates, responsable |
| `admin/closure/route.test.ts` | 5 | Autorización, validación y errores 409 |
| Secreto del cierre | 1 | Reglas de `ADMIN_CLOSURE_SECRET` |
| Pozo (D3) | 7 | Pozo insuficiente |
| Asignación | 7 | D7, D8 y D3 |
| `req-c6-cierre-pozo.spec.ts` (E2E) | 5 × 2 | — |
| `req-c6-cierre.spec.ts` (simulación) | 2 × 2 | — |
| `closure.db.test.ts` (@db) | 5 | Pendiente de ejecución |

**Pruebas actualizadas porque representaban reglas reemplazadas** (no se eliminó ninguna regla vigente):

| Archivo | Regla reemplazada | Nueva regla |
|---|---|---|
| `prizePool.test.ts` | "Pozo insuficiente sin montos" | Prioridad por categoría (D3) |
| `prizeAllocation.test.ts` | "Ganadores individuales excluidos de El Constante" | Pueden ganarlo (D7) |
| `prizeAllocation.test.ts` | "Monto libre al campeón" y `pool_pending` | Pendiente de la organización (D8) |
| `prizeAllocation.test.ts` | "Pozo insuficiente inválido" | Montos por prioridad (D3) |
| `prizes.test.ts` | Texto de acumulación | Texto según D7 |
| `req-multirregion-…` (E2E) | Pozo de 5 sin montos | Montos con marcas de premio reducido |
| `req-rf114-…` (E2E) | Textos D7 y D8 anteriores | Textos nuevos |
| Etapa anterior | Perseverancia, mínimo de 50 en Especialista, KDA 101 | Reglas del ciclo 6 |

**Ajustes de infraestructura de pruebas** (por la refactorización y no por reglas):
- `challenges/route.test.ts`: responde la consulta del cierre y verifica `closure: open`.
- `statsConsistency.test.ts`: revisa `src/lib/leaderboardServer.ts`.
- `page.test.tsx`: el mock incluye `useChallengesQuery`.
- `schemaConsistency.test.ts`: espera 9 tablas.
- Fixture E2E: cierre aprobado.
- Las carpetas de evidencias aceptan `RF-C6-NN`.

**Evidencias:**
- `evidencias/capturas/RF-C6-14/` y `evidencias/capturas/RF-C6-07/` (E2E).
- `evidencias/capturas/RF-C6-14/<proyecto>/0{1..4}-*.png` (simulación).
- `evidencias/playwright-report/index.html`.

## 3. Migraciones

- **Nueva:** `scripts/sql/2026-12-c6-tournament-closure.sql`, idempotente y no destructiva. Incluida también en `/api/setup`, `apply-migrations.mjs` y `docs/MIGRACIONES.md`.
- **Tablas:**

  | Tabla | Contenido |
  |---|---|
  | `tournament_closures` | Estado del cierre; `CHECK`: aprobado exige fecha y responsable |
  | `tournament_final_standings` | Rango definitivo por participante; `CHECK`: una resolución manual exige evidencia |
  | `tournament_results` | Resultados en JSONB y su huella |

  Además, el índice por estado de captura.
- **No se ejecutó en ningún entorno.** Si la migración no está aplicada, el sitio funciona como antes y el cierre figura "sin iniciar".
- Pasos para una rama Neon aislada: `docs/CYCLE_6_VALIDACION_MANUAL.md` §5.

## 4. Riesgos

1. **Migración y secreto antes del 16-feb-2027:** sin la migración ni `ADMIN_CLOSURE_SECRET`, el cierre no se puede ejecutar y los resultados quedan provisionales después del fin.
2. **Captura real contra Riot no probada:** solo se validó con Riot simulado.
   - Es posible que los filtros `startTime`/`endTime` de match-v5 no se comporten como se espera; la segunda lectura y la espera de 10 minutos mitigan el retraso de Riot.
   - Con una clave de desarrollo, el ritmo de llamadas obliga a varias ejecuciones; el procedimiento es reanudable.
3. **Cumplimiento de la prohibición de jugar tras el cierre:** depende de los participantes. Quien juegue queda en revisión y requiere evidencia.
4. **Pozo antes del ciclo 7:**
   - Hasta RF-C7-11, el pozo estimado cuenta a los participantes activos, de modo que un retiro previo al inicio lo reduce.
   - El congelamiento al inicio y el reemplazo de `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` están planificados para el ciclo 7.
   - Al aprobar el cierre, el pozo queda fijado con el valor vigente.
5. **Revertir una aprobación** no está soportado en la aplicación; requiere intervención manual con respaldo.
6. **Refactorización** de `/api/leaderboard` y `/api/challenges` (la lógica pasó a `src/lib/*Server.ts`): cubierta por la suite completa sin regresiones.

## 5. Pendientes de validación manual

- Recorrido visual en simulación: `docs/CYCLE_6_VALIDACION_MANUAL.md` §1–§4, incluido el cierre desde el panel.
- `pnpm db:migrate:testing` + `pnpm test:db` en una rama Neon aislada (D11).
- Configuración en Vercel: `ADMIN_CLOSURE_SECRET` (el pozo congelado reemplaza a `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` en el ciclo 7).
- Confirmar el uso público de la identidad del streamer en la DEMO (D10).
- Versionar la auditoría y los informes al aprobar el ciclo (D12). `feature/speedrun` no se tocó.

## 6. Archivos

**Nuevos:**

| Área | Archivos |
|---|---|
| Lógica del cierre | `src/lib/closure/{capture,riot,repository,results,service}.ts` |
| Servidor | `src/lib/challengesServer.ts`, `src/lib/leaderboardServer.ts` |
| Tipos | `src/types/Closure.ts` |
| Endpoint | `app/api/admin/closure/route.ts` |
| UI | `src/components/ClosureNotice/` |
| Simulación | `src/mock/server/closureStore.ts` |
| Migración | `scripts/sql/2026-12-c6-tournament-closure.sql` |
| Pruebas | cuatro archivos unitarios nuevos (cierre y endpoint) más `tests/db/closure.db.test.ts`, `tests/e2e/req-c6-cierre-pozo.spec.ts` y `tests/e2e-mock/req-c6-cierre.spec.ts` |
| Documentación | `docs/CIERRE_TORNEO.md`, `docs/CYCLE_6_PLAN.md`, `docs/CYCLE_6_VALIDACION_MANUAL.md` y este informe |

**Modificados:**

| Área | Archivos |
|---|---|
| Lógica | pozo, asignación, premios, `adminAuth` |
| Rutas | leaderboard, challenges, setup, mock |
| Hooks | pozo y asignación |
| UI | `/stats`, `/ranking`, reglamento |
| Simulación | escenarios, store, panel, interceptor |
| Configuración | `.env.example` (placeholder, sin valores) |
| Documentación | `docs/MIGRACIONES.md`, `TAREAS_PENDIENTES.md`, `SOLOGAE_CURRENT_STATUS.md` |

En total, 57 archivos versionados modificados (+1231 / −1526) más los nuevos sin versionar.

## 7. Recomendaciones para el ciclo 7 (sin iniciar)

Requerimientos futuros registrados en `docs/TAREAS_PENDIENTES.md`:

La planificación definitiva está en `docs/PLANIFICACION_CICLOS_7_9.md` (ver §9 de este informe). Reemplaza la propuesta anterior:
- "registro de pagos e invitados" se **eliminó**;
- RF-C7-STREAM-01 y RF-C8.1-MULTISTREAM-01 se convirtieron en RF-C7-12/13 y RF-MS-01…16.

## 8. Revisión del reglamento contra el PDF oficial (2026-12-19)

- **Referencia:** `Reglamento_SoloGae_2_Premios_Actualizados.pdf` (10-dic-2026, 5 páginas). No se encontró el archivo con el sufijo "(2)", por lo que se usó este.
- **Descarga:** el PDF se copió a `public/documentos/reglamento-sologae-2.pdf` y se descarga desde la sección «Descargar el reglamento (PDF)» de `/reglamento`.
- **Estado:** pendiente de aprobación de la organización.

| Tema (sección del PDF) | PDF | Reglamento anterior | Reglamento corregido |
|---|---|---|---|
| 01 Introducción | "Competencia amistosa… rendimiento, constancia y juego limpio" | Ausente | Agregada |
| 01 Fechas, pago, servidores, zona horaria | Sí | Igual | Sin cambios |
| 02 Tipo de cuenta | Cuenta nueva **recomendada**; secundaria o existente ≤ Platino 1, salvo aprobación expresa | **Obligatoria** una cuenta nueva o sin clasificar durante una temporada completa (error del ciclo 6) | Igual que el PDF |
| 02 Una sola cuenta, propia y declarada | Sí | "Una sola cuenta propia" | Igual que el PDF |
| 02 Elo mínimo / máximo, cuenta principal | Sin mínimo; Maestro 100 LP; principal obligatoria; revisión manual | Igual | Sin cambios de fondo |
| 02 Principal como cuenta de competición | No lo menciona (queda en "salvo aprobación expresa") | Solo con aprobación (ciclo 5) | **Se mantiene** (ver la diferencia 1 más abajo) |
| 02 Compartir o cambiar la cuenta | Prohibido / no se permite | Igual | Sin cambios |
| 03 Inscripción, pagos y devoluciones | Formulario oficial, antes del inicio, transferencia o PayPal, devoluciones | Igual ("formulario de Google") | "Formulario oficial (Google Forms)" |
| 03 Invitados | No figura | No pagan y pueden ganar (D9) | **Eliminados** (19-dic): todo participante confirmado aporta al pozo |
| 04 Partidas válidas | SoloQ "con la cuenta inscrita"; repetidas "por error técnico" | Sin esas precisiones | Agregadas |
| 04 Ranking y datos de Riot | Sí | Igual | Sin cambios |
| 04 Cierre y congelamiento | No figura | D1/D2 | Sin cambios (decisión posterior) |
| 05 Pozo | Confirmado al inicio; tabla con ejemplo de 20 pagos | Tabla sin ejemplo; ejemplo en el texto | Tabla del PDF con columna "Ejemplo: 20 pagos" |
| 05 Pozo insuficiente | No figura | Prioridad D3 | Sin cambios (decisión posterior) |
| 06 Campeón y Top 2 | Desempates; resolución verificable | Igual | Sin cambios |
| 06 Mejor Racha | Desempates del PDF | Igual | Sin cambios |
| 06 Especialista | Mínimo 50 partidas con el campeón | Sin mínimo | **Sin mínimo** (prevalece la decisión) |
| 06 Mejor KDA | 101 partidas | 100 | **100** (prevalece la decisión) |
| 06 El Constante | 3 partidas por día, sorteo | Igual | Sin cambios |
| 07 Exclusiones de El Constante | Solo quienes no ganaron otro premio | Excluye solo al Top 1 y al Top 2 (D7) | **D7** (prevalece) |
| 07 Resultados no definitivos | Por empates **o revisiones** pendientes | Solo empates | Agrega "revisiones" |
| 07 Sin ganador | Se suma al Campeón general | Campeón conserva el 50 %; si no, pendiente (D8) | **D8** (prevalece) |
| 08 Conducta | Lista y matiz de frustración | Igual (incluía DuoQ en §8) | DuoQ pasa a §10 |
| 09 Sanciones generales | Sin sanciones automáticas por estadísticas **o coincidencias** | "Solo en estadísticas" | Agrega "o en coincidencias de partidas" |
| 09A Prohibición de DuoQ | Dúo con cualquier jugador; hasta 3 partidas no es sanción automática; casual sin sanción; con otra cuenta permitido; revisión manual | 4 puntos resumidos | **Sección 10 completa** |
| 09B Efecto de las suspensiones | 3 puntos | Igual, más "no quita el derecho a premios" | Sección 11 (conserva el punto adicional) |
| 10 Abandonos | Sí | Igual | Sección 12, sin cambios |
| 11 Consultas | Medios oficiales; evidencia recomendada | Solo el formulario | Sección 13, con la evidencia recomendada |
| 12 Aceptación y situaciones excepcionales | Aceptación íntegra; resoluciones sin efecto retroactivo; independiente de Riot | **Ausente** | Sección 14 agregada |

**Diferencias resueltas por la organización:**

1. **Cuenta principal como cuenta de competición:** se mantiene, solo con aprobación expresa de la organización.
2. **Suspensiones:** una suspensión, por sí sola, no quita el derecho a premios. Se mantienen el rango y los LP informados por Riot y las reglas vigentes sobre las partidas jugadas durante una suspensión.
3. **PDF descargable regenerado:**
   - Contiene las mismas reglas que la web, incluidas todas las decisiones del ciclo 6.
   - Tiene 7 páginas y conserva el formato del original: banda azul por capítulo, títulos dorados numerados "NN |", tablas con encabezado azul y pie con número de página.
   - Se eliminó la advertencia de diferencias de la web.
   - **Cómo se genera:**

     | Elemento | Archivo o detalle |
     |---|---|
     | Fuente | `scripts/docs/reglamento-pdf.html` |
     | Generador | `scripts/docs/build-reglamento-pdf.mjs`, con Chromium de Playwright (sin dependencias nuevas). Falla si alguna página desborda |
     | Archivo publicado | `public/documentos/reglamento-sologae-2.pdf` |

   - **Verificación:**
     - `pdftotext` (7 páginas; sin "temporada competitiva", "50 partidas", "101" ni "se suma al Campeón").
     - Revisión visual de las 7 páginas.
     - Prueba E2E de paridad: cada oración del PDF figura en `/reglamento`.

**Pruebas:**
- Se agregó `tests/e2e/req-c6-reglamento-pdf.spec.ts` (4 pruebas × 2 proyectos), que cubre:
  - cuentas;
  - secciones recuperadas;
  - descarga del PDF (200, `application/pdf`, 7 páginas, título);
  - ausencia de la advertencia de diferencias;
  - paridad de reglas entre el PDF y la web.
- `req-rf114`: textos de cuenta según el PDF. Se reemplazó la regla RF-C6-11 errónea y ahora se verifica que **no** aparezca "temporada competitiva completa". También se ajustó "formulario oficial (Google Forms)".
- `req-rf103`: el índice pasa de 11 a 15 entradas (14 secciones más la descarga).

## 9. Cierre del ciclo 6: sin invitados, alcance de pagos y planificación (2026-12-19)

### 9.1 Correcciones

**Reglamento web y PDF:**
- Se eliminaron las referencias a invitados gratuitos.
- §3: "El pozo se confirma al inicio del torneo, con los participantes confirmados por la organización."
- §5: "El pozo se forma con la inscripción de $15.000 CLP de cada participante confirmado…".
- Los ejemplos se expresan en participantes (20 → $300.000; 5 → $75.000; "menos de 6 participantes").
- No se agregaron cláusulas sobre quién financia las inscripciones.
- El PDF se regeneró: 7 páginas, sin "invitad", y la prueba de paridad pasa.

**Tooltip del pozo (`/stats`):** se quitó la fila "Invitados", para no distinguir entre participantes.

**Sin cambios de arquitectura:**
- `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`, la estimación con participantes activos y los textos "Pagos confirmados" de la UI quedan como están.
- Su reemplazo es RF-C7-11 (`docs/PLANIFICACION_CICLOS_7_9.md` §2.2).

### 9.2 Pruebas actualizadas (regla reemplazada: invitados D9)

| Prueba | Cambio |
|---|---|
| `PrizePoolRules.test.tsx` | Ahora exige que **no** aparezca "invitados" |
| `req-rf114` | Quita "invitados" de los textos esperados; exige "con los participantes confirmados por la organización" y verifica la ausencia de "invitados" y "no aportan al pozo" |
| `req-c6-cierre-pozo` | Verifica que no haya invitados y que aparezca el texto nuevo del pozo |
| `req-c6-reglamento-pdf` | "Ejemplo: 20 participantes" |

### 9.3 Backlog y planificación

- **Eliminados:** pagos (registro, confirmación, estados, historial, conciliación, panel), invitados e `is_guest`. Afecta a PAR-07, CFG-07, O9, el ítem 9 de la auditoría y "Invitados y pagos" del ciclo 7 anterior.
- **Nuevos:**

  | Ciclo | Objetivo | Requerimientos |
  |---|---|---|
  | 7 | Administración y preparación del streaming multiplataforma | RF-C7-01…14 |
  | 8 | Automatización y estabilidad | RF-C8-01…06 |
  | 8.1 | Integración multiplataforma y Multistream | RF-MS-01…16 |
  | 9 | Integración y salida a producción | RF-C9-01…07 |

- **Detalle y dependencias:** `docs/PLANIFICACION_CICLOS_7_9.md`. Estados: `docs/TAREAS_PENDIENTES.md`.

### 9.4 Pendientes para aprobar el ciclo 6

1. Validación manual final en simulación (`docs/CYCLE_6_VALIDACION_MANUAL.md` §1–§4, incluidos el PDF y la ausencia de invitados).
2. **Antes de producción** (se mantienen y pasan a RF-C9-03/04):
   - `pnpm test:db` en una rama Neon aislada;
   - captura del cierre con Riot real.
3. Aprobación para versionar los documentos y los cambios del ciclo (D12). No hay commits, push, fusiones, migraciones ni despliegues.
