# SoloGae 2 — Auditoría funcional y técnica del estado actual

> **Fecha de la auditoría:** 2026-12-19 · **Rama auditada:** `feature/legal-y-contacto` (HEAD `669067a`, árbol limpio).
> **Alcance:** solo análisis. No se modificó código, no se ejecutaron migraciones, no hubo despliegues ni conexiones a
> bases de datos, Riot o Twitch reales. Este archivo es el único creado.
> **Referencia funcional:** las definiciones de SoloGae 2 entregadas por la organización para esta auditoría
> (en adelante, "reglas vigentes"). Cuando la documentación histórica y las reglas vigentes difieren, se informa aquí
> y no se corrige.

---


> **Actualización 2026-12-19 — Ciclo 6 completo** (rama `feature/ciclo-6-reglamento-premios`, sin commit): RF-C6-01…16
> implementados con las decisiones D1–D12. Incluye el congelamiento del ranking (captura en dos lecturas, revisión
> administrativa, aprobación protegida) y los resultados definitivos persistidos en el servidor. Pozo insuficiente por
> prioridad; El Constante excluye solo al Top 1 y al Top 2; el campeón conserva el 50 %. Pruebas: unitarias 596/596, E2E
> 159/13/0, simulación 49/7/0, build y control de bundle OK. **Pendiente:** aplicar la migración del cierre en una
> rama Neon aislada y ejecutar `test:db` (D11), configurar `ADMIN_CLOSURE_SECRET` y los pagos confirmados.
> Detalle: `docs/CYCLE_6_REPORT.md`. Este documento fue reconstruido desde el registro de la sesión de auditoría.
>
> **Actualización de alcance (2026-12-19):**
> - Sin invitados gratuitos ni gestión de pagos: todo participante confirmado aporta $15.000 y el pozo se congela al inicio (ciclo 7).
> - Se eliminan PAR-07, CFG-07, O9 y el ítem 9 del backlog.
> - Hoja de ruta vigente (ciclos 7 a 10): `docs/PLANIFICACION_CICLOS.md` (reemplaza a `PLANIFICACION_CICLOS_7_9.md`); la tabla del §13 se actualizó.
>
> **Actualización 2026-12-20 — Ciclo 7 APROBADO por la organización** (congelamiento del pozo validado manualmente; lease, recuperación y línea base validados por pruebas automatizadas). Activación y validación productiva: Ciclo 9.
>
> **Actualización 2026-12-19 — Ciclo 7 completo en código** (rama `feature/speedrun`, sin commit): automatización y
> estabilidad operativa (RF-C7-01…11). Worker de Cloudflare `sologae-scheduler` (crons desactivados), `POST /api/jobs/ingest`
> y `/api/jobs/snapshot` con lease atómico compartido con las rutas antiguas, capturas por franja de 30 min, línea base del
> torneo con aprobación, **pozo congelado** (participantes confirmados × $15.000; se eliminó `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`),
> cliente de Riot configurable, registro de ejecuciones, `GET /api/jobs/status`, alertas por Resend y procedimientos
> administrativos por script. **Pendiente (organización):** migraciones `2027-01-c7-*.sql` (rama aislada y luego producción),
> `SCHEDULER_SECRET` en Vercel y Cloudflare, `ALERT_EMAIL_TO`, desplegar el Worker y activar los crons antes del 15-ene,
> retirar el cron de Vercel; `test:db` y Riot real siguen pendientes. Detalle: `docs/CYCLE_7_REPORT.md`.

## 1. Resumen ejecutivo

- **Avance funcional estimado: ~64 %** (ponderado) sobre 83 requerimientos únicos; **41 %** si solo se cuentan los
  plenamente implementados. La metodología está en §4.3. **Este porcentaje no mide la preparación para producción**,
  que hoy es **insuficiente**: hay 7 bloqueantes P0 (§11).
- **Base técnica sólida.** `typecheck`, `lint` y `lint:e2e` sin errores; **550/550 pruebas unitarias** (86 archivos);
  build aislado correcto; 0 vulnerabilidades en dependencias de producción; **E2E headless 149 aprobadas, 13 omitidas
  y 0 fallidas**, ejecutado en esta auditoría. La ingesta de partidas (cola 420, periodo, duplicados, reintentos 429), el ranking multirregión,
  los perfiles, el histórico por día y hora, el módulo de Twitch (RF-73/74/132), las páginas legales y el modo
  simulación están implementados y probados.
- **Las reglas de premios en el código y en el reglamento publicado corresponden al ciclo 5, no a las reglas vigentes:**
  - sigue existiendo **Perseverancia** (eliminada);
  - **no existe la categoría Top 2** ($30.000);
  - **Especialista exige 50 partidas** con el campeón (las reglas vigentes: sin mínimo);
  - **Mejor KDA exige 101 partidas** (las reglas vigentes: al menos 100);
  - **El Constante** excluye a los ganadores de Racha, OTP y KDA, y **no excluye al Top 2**;
  - el reglamento admite cuentas existentes de hasta **Platino 1** (las reglas vigentes: cuenta nueva o sin clasificar
    durante una temporada completa);
  - el reglamento **no menciona la prohibición de DuoQ**.
- **Riesgos operativos críticos:**
  - el ranking **no se congela al cierre**: se consulta a Riot en vivo, así que Campeón y Top 2 cambiarían si alguien
    juega después del 16-feb 00:00;
  - no hay constancia de la **API Key de producción de Riot**;
  - los snapshots diarios dependen de una **tarea manual de Windows**;
  - la ingesta corre **una sola vez al día**;
  - `main` está **14 commits atrasada** respecto de esta rama, y la DEMO vive en otra rama sin integrar.
- **Administración:** no hay herramientas de pagos, invitados, edición de participantes ni sanciones. Todo eso exige SQL
  manual sobre la base de producción. Solo existe el importador CSV (protegido con secreto).

---

## 2. Estado actual del proyecto y ramas

### 2.1. Ramas (verificado con `git`, sin cambiar de rama)

| Rama | Último commit | Fecha | Relación | Observación |
|---|---|---|---|---|
| `main` (local y `origin`) | `cfb2caf` Merge PR #7 | 2026-11-21 | **14 commits detrás** de HEAD | No contiene ningún ciclo autónomo (1–5), ni simulación, ni contacto, ni asignación de premios. Si Vercel despliega `main`, producción está en este estado. |
| `desarrollo` (`origin`) | `b3bc8e1` Merge PR #13 | 2026-12-07 | 2 commits detrás de HEAD | Ciclos 1–3 y simulación. **La rama local `desarrollo` está desactualizada** (`f8ef8b6`). |
| `feature/sologae-demo` | `e1cb976` "." | 2026-12-07 | Diverge de `b3bc8e1` (+1 commit) | **Única rama con `DEMO_MODE` (RF-101)**. No contiene los ciclos 4 y 5. |
| `feature/legal-y-contacto` (HEAD) | `669067a` "." | 2026-12-08 | `b3bc8e1` + 2 commits | Ciclos 4 (`65add61`) y 5 (`669067a`). No contiene DEMO. Publicada en `origin`. |
| Otras `feature/*`, `develop/*` | — | ≤ 2026-12-06 | Ya integradas | Pueden archivarse. |

- **No existen ramas llamadas `develop` ni `demo`**: sus equivalentes son `desarrollo` y `feature/sologae-demo`.
- **Integración pendiente:** `feature/sologae-demo` y `feature/legal-y-contacto` tocan los mismos archivos
  (`HomeStreams`, `Navbar`, `layout.tsx`, `middleware.ts`, `src/mock/server/*`, `INFORME_EJECUCION.md`,
  `TAREAS_PENDIENTES.md`), así que se esperan conflictos al integrarlas. `docs/INTEGRACION_DEMO_CICLO4.md` describe la
  integración prevista.
- **Último despliegue verificable:** NO VERIFICABLE. No existe `.vercel/` ni acceso a Vercel desde el repositorio.
  `help/procedures/riot-production-key.md` menciona el dominio `https://www.sologae-challenge.cl/`.
- **Historial:** los dos últimos commits y el de la DEMO tienen como mensaje "." (sin descripción). Los cambios que
  contienen sí están documentados en `docs/INFORME_EJECUCION.md` (ciclos 4 y 5). No se detectaron cambios de código
  posteriores al 2026-12-08 sin documentar.

### 2.2. Stack y estructura

- Next.js 15.5.29 (App Router), React 19.3, TypeScript 5.9 estricto, Neon serverless 1.1, TanStack Query 5,
  Zustand 5, Recharts 3, Vitest 4 y Playwright 1.65.
- 11 páginas y 31 rutas API. Lógica en `src/lib`, constantes en `src/constants`, simulación en `src/mock` y `mocks/`.
- Pruebas: 86 archivos unitarios co-ubicados, 14 specs E2E (`tests/e2e`), 6 specs E2E de simulación (`tests/e2e-mock`)
  y 2 suites de base de datos (`tests/db`, solo para una rama Neon `testing`).

---

## 3. Inventario de funcionalidades

### 3.1. Páginas públicas

| Ruta | Estado | Contenido |
|---|---|---|
| `/` | Visible | Periodo y cuenta regresiva (`Countdown`), pozo y participantes, desafío activo/predicción, Top 5, jugadores destacados, últimas partidas, streams de Twitch en el banner (RF-73). |
| `/ranking` | Visible | Tabla general multirregión con filtros (región, liga, rol, favoritos, en partida), fila expandible, estado administrativo, LP del día, enlaces a perfil y OP.GG. |
| `/player/[riotId]` | Visible | Perfil: historial con detalle, estadísticas, campeones, KDA, W/L, rachas, evolución de Elo, histórico por día y hora, predicción, sincronización, Twitch y OP.GG. |
| `/stats` | Visible | "Desafíos y estadísticas": pozo y distribución, 6 tarjetas de premios (incluye **Perseverancia**), partidas perfectas, Tops, mejores días y coincidencias entre participantes. |
| `/reglamento`, `/terminos-y-condiciones`, `/politica-de-privacidad`, `/contacto` | Visibles | Páginas informativas (ciclos 4 y 5). Contacto con formulario. |
| `/live` ("Torneos") | **Oculta** | Partidas en vivo (spectator) y panel de streams. Redirige a `/` (`app/live/page.tsx:9-11`, `FEATURES.tournamentsPage=false`). |
| `/admin/importar-participantes` | Pública sin enlace | Interfaz del importador. La API exige `ADMIN_IMPORT_SECRET`. La página en sí es estática y accesible. |

### 3.2. Clasificación de funcionalidades no visibles

| Funcionalidad | Clasificación | Evidencia |
|---|---|---|
| Sección Torneos `/live` (partidas en vivo + `RightPanel`) | **Oculta temporalmente** | `src/constants/features.ts:9`; `app/live/page.tsx:9-11` |
| Contenido del banner de Inicio (hero) | **Oculta temporalmente** | `features.ts:11`; `src/components/HomeHiddenSections` |
| Banner de comunidad | **Oculta temporalmente** | `app/page.tsx:57` (`SHOW_COMMUNITY_BANNER = false`) |
| Lemas decorativos (`BannerMotto`) | **Oculta temporalmente** | `features.ts:15` |
| Login y registro | **Deshabilitada** (sitio de solo lectura) | `src/components/Navbar/index.tsx:123` |
| Canal de contacto `NEXT_PUBLIC_CONTACT_URL` | **Deshabilitada** (`@deprecated`, reemplazada por `/contacto`) | `src/constants/site.ts:34` |
| Premio "Mayor Progresión" | **Eliminada** como premio (las estadísticas se conservan) | `src/constants/prizes.ts:8-9` |
| Torneo 5v5 dentro del pozo | **Eliminada** del pozo | `prizes.ts:10-11` |
| Perseverancia | **Debe eliminarse** según las reglas vigentes. Sigue activa en código y reglamento. | §5 |
| Página de **torneos históricos / ediciones anteriores** | **No existe** en ninguna rama. Lo único oculto es `/live` (partidas en vivo). La retención histórica es solo una estrategia documentada (`docs/RETENCION_HISTORICA.md`, RF-129). | Búsqueda en `app/` y `src/` |
| Registro de pagos y confirmación de pago por participante | **Disponible únicamente en simulación** (`mocks/data/payments.json`, `src/mock/server/store.ts:205-237`). No existe en el esquema real. | §7 |
| `DEMO_MODE`, `DemoBadge`, `demoGuard` | **Disponible únicamente en la rama DEMO** (`feature/sologae-demo`) | `git show e1cb976 --stat` |
| Avisos "estadísticas simuladas / stream real" (RF-113) | **Implementada parcialmente** (apagada: `false` literal) | `src/constants/dataSource.ts:5` |
| Estado de sincronización por participante (RF-75) | **Implementada parcialmente** (la tabla no está migrada; el código tolera su ausencia) | `docs/MIGRACIONES.md` |

### 3.3. Herramientas administrativas

| Necesidad | Disponible hoy | Falta |
|---|---|---|
| Alta de participantes | Importador CSV web (vista previa y confirmación), `POST /api/admin/participants/import` con `ADMIN_IMPORT_SECRET` (≥ 32 caracteres, distinto de los demás secretos) | Edición, baja y corrección: solo con SQL manual. El importador solo inserta (`ON CONFLICT DO NOTHING`, `route.ts:232-234`). |
| Pagos | Variable `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` (cantidad total; requiere rebuild) | Registro por participante, fecha de pago, estado y conciliación |
| Invitados | — | Marca de invitado y exclusión del pozo |
| Estados y sanciones | Esquema: `competition_status`, `prize_eligible`, `participant_sanctions` (warning, suspension, prize_forfeit, disqualification) | Interfaz o endpoint: hoy solo con SQL en Neon producción |
| Configuración del torneo | Variables `NEXT_PUBLIC_EVENT_*` (requieren redeploy) y constantes en código | Configuración sin redeploy (opcional) |
| Actualizaciones manuales | `scripts/ingest-matches.ps1`, `scripts/snapshot.ps1` con `SNAPSHOT_SECRET`; `/api/match-debug` | Panel o comando de reintento, y vista de errores de sincronización |
| Información incorrecta | — | Corrección de alias, Twitch, región, Riot ID |
| Cierre y ganadores | `scripts/admin/draw-record.mjs`, `constant-draw.mjs` (registro inmutable en `prize_draws`) | Congelamiento del ranking final, acta de ganadores y publicación del resultado definitivo |
| Autenticación | Bearer con comparación en tiempo constante, falla cerrado (`src/lib/adminAuth.ts`) | Login de administración (no requerido mientras el volumen sea bajo) |

---

## 4. Matriz de requerimientos y estados

**Estados:** IMPL = implementado · PARC = parcial · PEND = pendiente · DESACT = desactualizado ·
VM = validación manual · DEC = decisión pendiente · NOVER = no verificado.
**Prioridad:** P0–P3 (§8). **Complejidad:** B (baja), M (media), A (alta).
**Tipo de acción:** Err = error técnico · Func = funcionalidad nueva · Org = decisión de la organización ·
Conf = configuración.

### 4.1. Configuración del torneo (CFG)

| ID | RF | Descripción | Estado | Evidencia (archivo:líneas) | Pruebas | Diferencia con lo solicitado | Acción pendiente | Prio |
|---|---|---|---|---|---|---|---|---|
| CFG-01 | RF-09, RF-115 | Nombre "SoloGae 2" y periodo 15-ene-2027 00:00 → 15-feb incluido | PARC | `src/constants/edition.ts:41-47` (`OFFICIAL_EVENT_PERIOD`); `src/constants/events.ts` (`getEventConfig` lee `NEXT_PUBLIC_EVENT_*`) | `officialPeriod.test.ts`, `events.test.ts` | El periodo efectivo lo dan las variables de entorno. En `.env.local` **no coinciden** con el periodo oficial (año 2026). En Vercel: no verificable. `.env.example` sigue con el periodo de pruebas. | Conf: configurar las variables en Vercel y redeploy; actualizar `.env.example` | P0 · B |
| CFG-02 | RF-83 | Zona horaria America/Santiago | IMPL | `events.ts:16` (`EVENT_TIME_ZONE`); días de El Constante y fechas del perfil | `events.test.ts`, `activity.test.ts` | — | — | — |
| CFG-03 | — | Solo Ranked SoloQ (cola 420) | IMPL | `src/lib/ingest/matchDetail.ts:4,50`; `runIngestion.ts:75` (`?queue=420&type=ranked`) | `matchDetail.test.ts`, `runIngestion.test.ts` | — | — | — |
| CFG-04 | RF-02 | Multirregión (15 plataformas) | IMPL | `src/constants/regions.ts`; `scripts/sql/2026-12-rf02-participants-region.sql:38` | `regions.test.ts`, `req-multirregion-premios-historial.spec.ts` | En producción depende de la migración RF-02 (NOVER, ver §7). Sin la columna, todos quedan en LA2. | Verificar la migración en producción | P0 · B |
| CFG-05 | RF-03 | Ranking general unificado | IMPL | `app/api/leaderboard/route.ts`; `src/utils/sortByRank.ts` | `leaderboard/route.test.ts`, `sortByRank.test.ts` | — | — | — |
| CFG-06 | RF-15 | Inscripción $15.000 y recolección de pagos desde el 10-ene | IMPL | `edition.ts:16,24-28` | `prizes.test.ts` | Solo informativo. | — | — |
| CFG-07 | **ELIMINADO (2026-12-19)**: sin gestión de pagos ni invitados; todo participante confirmado aporta al pozo. Ver `docs/PLANIFICACION_CICLOS_7_9.md` §2.1 |
| CFG-08 | RF-15, D3 | Pozo definitivo = pagos efectivamente recibidos antes del inicio | PARC | `edition.ts:59` (`CONFIRMED_PAYMENTS` desde `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`); `prizePool.ts:113-119` | `prizePool.test.ts` | Es un número global incrustado en el build: cambiarlo exige redeploy. Sin él, el pozo "estimado" incluye a los invitados. | Conf (mínimo) o Func (registro de pagos, PAR-07) | P1 · B |

### 4.2. Participantes (PAR)

| ID | RF | Descripción | Estado | Evidencia | Pruebas | Diferencia | Acción | Prio |
|---|---|---|---|---|---|---|---|---|
| PAR-01 | — | Riot ID = cuenta de competición (con PUUID en caché, RF-79) | IMPL | `app/api/setup/route.ts` (participants: `game_name`, `tag_line`, `puuid`) | `RiotServerService.test.ts`, `runIngestion.test.ts` | — | — | — |
| PAR-02 | — | Alias | IMPL | Columna `alias` NOT NULL | `participantImport.test.ts` | — | — | — |
| PAR-03 | — | Canal de Twitch | IMPL | `twitch_username`; normaliza `@` y URL (`participantImport.ts:282-286`) | `participantImport.test.ts` | El valor `"RETIRADO"` en `twitch_username` se usa como marcador de retiro (`src/lib/eligibility.ts:43`). Es deuda técnica. | Migrar el marcador a `competition_status` | P2 · B |
| PAR-04 | RF-02 | Servidor | IMPL | Columna `region` + CHECK | `regions.test.ts` | — | — | — |
| PAR-05 | A4 | Cuenta principal | PARC | El CSV la lee, pero **no se guarda** por decisión de privacidad (`participantImport.ts:241-243`) | `participantImport.test.ts` | La revisión es externa al sitio. No queda registro de qué principal se revisó. | Org: confirmar que la revisión queda fuera del sitio | P2 · B |
| PAR-06 | RF-04, RF-62 | Importación CSV desde Google Forms | PARC | `src/lib/participantImport.ts:31` (plantilla `riot_id,alias,region,twitch,cuenta_principal,estado`); alias de encabezado en `:178-193`; las columnas desconocidas se ignoran (`:220-222`) | `participantImport.test.ts`, `route.test.ts`, `ParticipantImport.test.tsx`, `req-rf04-importador.spec.ts`, `tests/db/import.db.test.ts` | Google Forms exporta encabezados con el texto de cada pregunta (p. ej. "Riot ID de tu cuenta de competición"), que **no se reconocen**: hay que renombrar columnas a mano. No importa invitado ni pago. Solo inserta. La confirmación exige la migración RF-02. | VM con una exportación real del formulario; Func: mapeo de encabezados del formulario oficial | P1 · B |
| PAR-07 | **ELIMINADO (2026-12-19)**: sin gestión de pagos ni invitados; todo participante confirmado aporta al pozo. Ver `docs/PLANIFICACION_CICLOS_7_9.md` §2.1 |
| PAR-08 | RF-71 | Estados activo / suspendido / retirado / descalificado | PARC | CHECK `competition_status IN ('active','withdrawn','suspended','disqualified')` (`scripts/sql/2026-12-rf71-participant-status.sql:38`); `eligibility.ts:13-36`; etiquetas en el ranking y desafíos | `eligibility.test.ts`, `req-rf66-categorias-premios.spec.ts`, simulación | Sin herramienta para cambiar el estado (SQL manual). El estado `suspended` no tiene efecto propio: el efecto lo dan los periodos de `participant_sanctions`. Además coexiste con la columna antigua `active` y el marcador "RETIRADO". | Func (herramienta) + Org (semántica de `suspended`) | P1 · M |
| PAR-09 | A3 | Elegibilidad: cuenta nueva o sin clasificar durante al menos una temporada completa | DESACT | `app/reglamento/page.tsx:86-89`: «Se recomienda… cuenta nueva. También se admite una cuenta secundaria o existente que… no supere Platino 1» y principal con aprobación | `req-rf114-reglamento-definitivo.spec.ts` (fija el texto actual) | Contradice la regla vigente. Validación 100 % manual. | Org confirma; Func: actualizar el reglamento y las pruebas | P0 · B |
| PAR-10 | A2 | Sin Elo mínimo; máximo Maestro 100 LP | VM | `reglamento/page.tsx:77-79` | `req-rf114…spec.ts` | El texto coincide con la regla vigente. **No hay validación automática** (Riot no entrega el pico histórico de forma directa). | Proceso manual de revisión en la inscripción | P1 · — |
| PAR-11 | A4 | Revisión de la cuenta principal | VM | `reglamento/page.tsx:80-83` | — | Manual por diseño. | Checklist de revisión para la organización | P1 · — |
| PAR-12 | — | Prohibido cambiar la cuenta de competición durante el torneo | PARC | De hecho no hay forma de cambiarla desde el sitio. El PUUID guardado sobrevive a un cambio de nombre del Riot ID (RF-79). El reglamento solo dice «una sola cuenta de competición propia» (`:72`). | — | No está explícito en el reglamento. | Func (texto) | P1 · B |

### 4.3. Ranking e integración con Riot (RIOT)

| ID | RF | Descripción | Estado | Evidencia | Pruebas | Diferencia | Acción | Prio |
|---|---|---|---|---|---|---|---|---|
| RIOT-01 | — | Integración con account-v1, league-v4, match-v5 y spectator-v5 por región | IMPL | `src/services/RiotServerService.ts:23-90`; `src/lib/spectator.ts`; `src/constants/regions.ts` | `RiotServerService.test.ts`, `riot/route.test.ts`, `spectatorCalls.test.ts` | — | — | — |
| RIOT-02 | — | Obtención y almacenamiento de partidas | IMPL | `src/lib/ingest/runIngestion.ts`; tabla `match_participants` | `runIngestion.test.ts`, `matchDetail.test.ts` | — | — | — |
| RIOT-03 | — | Liga, división y LP | IMPL | Consulta en vivo por request (`leaderboard/route.ts:201-210`), caché league 120 s, CDN `s-maxage=60` (`:294`) | `leaderboard/route.test.ts` | Ver RIOT-12. | — | — |
| RIOT-04 | RF-120 | Orden del ranking y desempate (rango → división → LP → WR exacto → victorias → resolución administrativa) | IMPL | `src/lib/prizeAllocation.ts:116` (`compareChampion`); `sortByRank.ts` | `prizeAllocation.test.ts`, `sortByRank.test.ts` | — | — | — |
| RIOT-05 | — | Solo partidas del periodo `[inicio, fin)` según la hora de inicio | IMPL | `matchDetail.ts:111-121`; `matchRules.ts:45-59` | `matchRules.test.ts`, `officialPeriod.test.ts` | — | — | — |
| RIOT-06 | — | Prevención de duplicados | IMPL | `UNIQUE (match_id, participant_id)` + `ON CONFLICT DO NOTHING` (`runIngestion.ts:105`); dedupe en `validTournamentMatches` | `runIngestion.test.ts`, `matchRules.test.ts` | — | — | — |
| RIOT-07 | — | Ingesta incremental y anti-huecos | IMPL | `runIngestion.ts:110-121` (lista toda la ventana y resta lo guardado; los más atrasados primero) | `runIngestion.test.ts` | El costo de listar crece con los días (1 llamada por cada 100 partidas por participante). Es aceptable para 20 personas. | — | — |
| RIOT-08 | — | Snapshots históricos de rango | PARC | `app/api/snapshot/route.ts` (solo en fase activa, `:35`); **no está en `vercel.json`** | `snapshot/route.test.ts`, `snapshots/route.test.ts` | Depende de `scripts/snapshot.ps1` en el Programador de tareas de un PC con Windows. Si el PC está apagado, se pierde el día (y la línea base del 15-ene). | Func/Conf: automatizar (cron o tarea externa) | P1 · B |
| RIOT-09 | RF-58, RF-59, RF-63 | Gráficos de evolución por día y hora | IMPL | `src/lib/history/performanceSeries.ts`; `PerformanceHistory/HistoryChart.tsx` | `performanceSeries.test.ts`, `historyConsistency.test.ts`, `req-rf63-historial-cinco-dias.spec.ts` | — | VM visual con datos reales | — |
| RIOT-10 | — | Manejo de errores, rate limits y reintentos | PARC | Ingesta: 429 con `Retry-After`, 3 reintentos y deadline (`riotClient.ts:7-9,60-75`); ranking: `catch` → sin rango | `riotClient.test.ts` | Intervalo fijo de 1,3 s, pensado para la clave de desarrollo: en 270 s caben unas 200 llamadas. Las rutas en vivo (ranking, perfil) no tienen backoff y degradan a "sin datos". No hay alertas. | Ajustar el ritmo según la clave de producción; ver TEC-04 | P1 · B |
| RIOT-11 | — | Tareas automáticas | PARC | `vercel.json`: un solo cron, `/api/ingest-matches` a las `0 9 * * *` (06:00 en Chile, UTC−3) | — | Las categorías se actualizan **una vez al día**. Si una ejecución queda incompleta, lo pendiente espera 24 h. Los snapshots no se automatizan. El plan de Vercel (no verificable) limita la frecuencia del cron. | Conf/Func: más ejecuciones (plan o cron externo) | P1 · M |
| RIOT-12 | — | **Ranking final congelado al cierre** (16-feb 00:00) | PEND | `leaderboard/route.ts:201-210` consulta el rango en vivo siempre; `snapshot/route.ts:35` deja de registrar al terminar; la asignación se calcula en el cliente con ese rango en vivo (`src/hooks/usePrizeAllocation.ts:23-34`) | Ninguna | Después del cierre, Campeón general y Top 2 cambian si alguien sigue jugando. No hay un rango final registrado. | Err + Org (regla de captura del rango final) | **P0 · M** |
| RIOT-13 | C7 | API Key de producción de Riot | PEND | `help/procedures/riot-production-key.md` (procedimiento; `public/riot.txt` no existe) | — | La clave de desarrollo expira cada 24 h y tiene un límite bajo: no sirve para 32 días. | Conf: solicitar y verificar el dominio ya | **P0 · B** (plazo externo) |
| RIOT-14 | RF-75 | Última sincronización por participante | PARC | `app/api/setup/route.ts` (tabla `participant_sync_status`); `src/lib/syncStatus.ts` | `syncStatusShared.test.ts`, `req-rf75-sincronizacion.spec.ts` (simulación) | La migración no está aplicada. Sin ella no se muestra el estado (tolerado). | Conf: migración RF-75 | P1 · B |

### 4.4. Categorías y premios (PRZ)

| ID | RF | Descripción | Estado | Evidencia | Pruebas | Diferencia | Acción | Prio |
|---|---|---|---|---|---|---|---|---|
| PRZ-01 | RF-11, RF-117 | Campeón general (Top 1) 50 %; solo puede ganar ese premio | IMPL | `src/constants/prizes.ts:84-97`; `prizeAllocation.ts:16-17` | `prizeAllocation.test.ts`, `PrizePoolRules.test.tsx` | Coincide (depende de RIOT-12 para el resultado final). | — | — |
| PRZ-02 | — | **Top 2: $30.000 fijos**; puede sumar Racha, OTP y KDA, pero no El Constante | PEND | No existe en `PrizeCategoryId` (`prizes.ts:14`) ni en la asignación | — | Categoría nueva. | Func + Org (desempate y qué pasa si el pozo no alcanza) | **P0 · M** |
| PRZ-03 | RF-72, RF-122 | El Constante $15.000, único ganador | DESACT | `prizes.ts:157-171`; `activity.ts:14` (≥ 3 partidas/día); sorteo en `constantDraw.ts` | `constantDraw.test.ts`, `prizeAllocation.test.ts` | Excluye a los ganadores de Racha, OTP y KDA (la regla vigente no lo dice) y **no excluye al Top 2** (la regla vigente sí). El empate se resuelve por sorteo administrativo, lo que garantiza un único ganador. El criterio de ≥ 3 partidas/día no aparece en las reglas vigentes. | Org confirma exclusiones y criterio; Func ajusta | P0 · B |
| PRZ-04 | RF-69 | Mejor racha: victorias consecutivas; desempate: segunda mejor racha → mayor KDA | DEC | `src/lib/challenges.ts:274-281`: desempata por segunda racha y luego por **KDA acumulado durante la mejor racha**; luego premio compartido | `challenges.test.ts`, `streaks.test.ts` | "Mayor KDA" es ambiguo: ¿KDA del torneo o de la racha? La regla vigente no dice qué hacer si el empate persiste. | Org | P0 · B |
| PRZ-05 | RF-66, RF-116 | Especialista: más victorias con un mismo campeón, **sin mínimo** | DESACT | `challenges.ts:46` (`SPECIALIST_MIN_CHAMPION_GAMES = 50`), `:120-132`; `prizes.ts:113-126`; reglamento `:251` | `challenges.test.ts` (49/50/51), `challenges/route.test.ts` | Contradice la regla vigente (A6 resuelto como 50). Desempates (WR → KDA → compartido) no confirmados en las reglas vigentes. | Func (quitar el mínimo y la UI de "faltan N") + Org (desempates) | P0 · B |
| PRZ-06 | RF-67 | Mejor KDA: **al menos 100** partidas elegibles | DESACT | `challenges.ts:41-42` (`KDA_MIN_VALID_GAMES = 101`); `prizes.ts:130-136` («más de 100… 101 o más») | `challenges.test.ts`, `route.kda.test.ts` | Desfase de una partida (100 queda fuera hoy). | Func (cambiar a 100) + Org (confirmar desempate por partidas perfectas) | P0 · B |
| PRZ-07 | RF-70, RF-95, RF-96 | **Perseverancia eliminada** | DESACT | Sigue activa en 13 archivos: `prizes.ts:141-156`, `challenges.ts:44,300-450`, `prizeAllocation.ts:215-284`, `prizePool.ts`, `activity.ts:16-17`, `Challenges/index.tsx`, `reglamento/page.tsx:182,208,271-280,325`, `api/challenges`, simulación | `prizeAllocation.test.ts`, `req-rf66…spec.ts` y otros (deben ajustarse) | Contradice la regla vigente. | Func (eliminación con pruebas) | P0 · M |
| PRZ-08 | RF-118 | Acumulación: Top 1 solo Campeón; Top 2 + Racha/OTP/KDA, sin Constante; Racha/OTP/KDA acumulables | DESACT | `prizes.ts:66-72`; `prizeAllocation.ts:16-23` | `prizeAllocation.test.ts` | Falta Top 2. El Constante tiene exclusiones distintas. Perseverancia figura como paso 4. | Func + Org (exclusiones de El Constante) | P0 · M |
| PRZ-09 | RF-15 | Distribución monetaria: "porcentaje del pozo" para Racha, OTP y KDA | DEC | `prizePool.ts:45-105`: hoy 50 % + $15.000 (Perseverancia) + $15.000 (Constante) y el **saldo en tercios** | `prizePool.test.ts` | Las reglas vigentes no fijan los porcentajes. Con Top 2 ($30.000) el saldo cambia. Pozo mínimo para que el saldo no sea negativo: 50 % + $45.000 ⇒ ≥ $90.000 (**6 pagos**). | Org | **P0 · B** |
| PRZ-10 | RF-119, RF-121 | Redistribución de premios sin ganador y premios compartidos | DEC | `prizeAllocation.ts:433` (`computeFinalAmounts`); `splitEvenly` | `prizeAllocation.test.ts` | Las reglas vigentes no las mencionan. ¿Siguen vigentes las decisiones B3 y B6? ¿Qué ocurre si no hay Top 2 elegible? | Org | P1 · B |
| PRZ-11 | RF-17, RF-19 | Progreso de los participantes y líderes actuales | IMPL | `src/components/Challenges`; `/api/challenges` | `challenges/route.test.ts`, `req-ciclo3-desafios.spec.ts` | Reflejará las reglas actuales hasta que se ajusten. | Ajustar junto con PRZ-02…08 | — |
| PRZ-12 | RF-117 | Determinación final de ganadores | PARC | Cálculo puro en el cliente (`allocatePrizes`); resoluciones y sorteos con CLI (`scripts/admin/draw-record.mjs`) | `prizeAllocation.test.ts`, `draw-record.test.ts` | Sin un rango final congelado (RIOT-12), el resultado "definitivo" no es estable. No hay un acta publicada en el servidor. | Func: cálculo final en el servidor con datos congelados | P1 · M |

### 4.5. DuoQ y sanciones (DUO)

| ID | RF | Descripción | Estado | Evidencia | Pruebas | Diferencia | Acción | Prio |
|---|---|---|---|---|---|---|---|---|
| DUO-01 | — | Detección de coincidencias entre participantes | PARC | `app/api/estadisticas/coincidencias/route.ts` (pares, `sameTeamCount`); se muestra **públicamente** en `/stats` (`StatsPage/index.tsx:102-118`) | `coincidencias/route.test.ts` | Cuenta las partidas en el mismo equipo, pero sin umbral, sin ventana temporal ni vista privada. Publicar "MISMO EQUIPO" puede leerse como una acusación (una coincidencia casual no es infracción). | Org (¿público o privado?) + Func | P1 · M |
| DUO-02 | — | Alerta para revisión manual por coincidencia reiterada | PEND | — | — | No existe. | Func (umbral configurable + vista o reporte para la organización) | P2 · M |
| DUO-03 | RF-71 | Advertencias, suspensiones y descalificaciones | PARC | Tabla `participant_sanctions` (`kind` warning, suspension, prize_forfeit, disqualification); `src/lib/suspensionsServer.ts` | `suspensions` (vía `matchRules.test.ts`, `leaderboardQueries.test.ts`), simulación | Los datos existen, pero solo se registran con SQL manual en producción. No hay auditoría de quién registró qué. | Func (herramienta mínima) | P1 · M |
| DUO-04 | RF-123 | Comportamiento durante una suspensión | IMPL | `matchRules.ts:55`; `leaderboard/route.ts:154-169,224` (descuenta partidas y victorias suspendidas de los totales); el rango y los LP de Riot no se tocan | `statsConsistency.test.ts`, `leaderboardQueries.test.ts` | Coincide con "LP de DuoQ no se descuentan". Excluir de categorías y totales las partidas **iniciadas durante** la suspensión es una decisión del ciclo 5 (B1) que las reglas vigentes no repiten. | Org confirma B1 | — |
| DUO-05 | RF-92 | Retirados y descalificados | IMPL | `eligibility.ts:26-36`; aparecen como "no elegible" en premios | `eligibility.test.ts`, `req-ciclo3-desafios.spec.ts` | — | — | — |
| DUO-06 | — | Reglamento: DuoQ prohibido, revisión con VOD, coincidencia casual no es infracción, suspensión de 1 día | DESACT | `reglamento/page.tsx`: la palabra "DuoQ" no aparece (solo "Ranked Solo/Duo"); las sanciones solo tratan el flameo (`:371-383`) | — | Falta la regla completa. | Func (texto) | P0 · B |

### 4.6. Páginas públicas (UI)

| ID | RF | Descripción | Estado | Evidencia | Pruebas | Diferencia | Acción | Prio |
|---|---|---|---|---|---|---|---|---|
| UI-01 | RF-09, RF-111 | Inicio: información, fechas, estado, cuenta regresiva | IMPL | `app/page.tsx:111-123`; `Countdown` | `Countdown.test.tsx`, `page.test.tsx`, `req-rf110-presentacion.spec.ts` | — | — | — |
| UI-02 | RF-15 | Inicio: participantes y pozo acumulado | PARC | `app/page.tsx:76-78,124-150` | `page.test.tsx` | El pozo es "estimado" con los activos (incluiría a los invitados) hasta configurar la variable. | Ver CFG-08 | P1 · B |
| UI-03 | — | Inicio: acceso a categorías y demás secciones | IMPL | Enlaces a `/stats` y `/ranking` (`app/page.tsx:146,172,186,245,352`) | `Navbar.test.tsx` | — | — | — |
| UI-04 | RF-03, RF-28, RF-82 | Ranking: liga, división, LP, estadísticas, estados, responsive | IMPL | `src/components/ParticipantsTable`; `app/ranking/page.tsx` | `req-rf28-responsive.spec.ts`, `rankingPositions.test.ts` | — | — | — |
| UI-05 | RF-58…RF-63, RF-76, RF-83 | Perfil: historial, estadísticas, campeones, KDA, W/L, rachas, Elo, gráficos, Twitch, OP.GG multirregión | IMPL | `src/components/PlayerProfile`, `PerformanceHistory`; `src/utils/OpGG.ts` | `player/route.test.ts`, `history/route.test.ts`, `OpGG.test.ts`, `req-rf63…spec.ts` | — | VM con datos reales | — |
| UI-06 | RF-19, RF-91…RF-96 | Desafíos `/stats` coherente con el reglamento vigente | DESACT | `src/components/Challenges/index.tsx` (6 tarjetas, incluye Perseverancia) | `req-rf66…spec.ts`, `req-ciclo3-desafios.spec.ts` | Muestra las reglas antiguas (ver PRZ). | Func | P0 · M |
| UI-07 | RF-73 | Twitch: mosaico, reproductor principal silenciado, miniaturas, cambio sin recargar, info del participante, 16:9 | VM | `src/components/HomeStreams/index.tsx:55,138-171`; `liveStreams.ts:54-61` (`muted=true`, `autoplay=true`, `parent`); `styles.css:22` (`aspect-ratio: 16/9`); `app/api/twitch/live/route.ts` | `HomeStreams.test.tsx`, `liveStreams.test.ts`, `twitch/live/route.test.ts`, `req-rf73-streams.spec.ts` | Probado con dobles. **Falta validar con Twitch real**: el `parent` del dominio de producción (`NEXT_PUBLIC_TWITCH_PARENT_DOMAINS`), la política de autoplay de cada navegador y la proporción en móviles reales. No filtra por categoría (muestra al participante en vivo aunque no juegue LoL) ni por `competition_status`. | VM en el dominio de producción | P1 · B |
| UI-08 | RF-74 | Fallback sin transmisiones (TV durmiendo) y estado de error | IMPL | `HomeStreams/index.tsx:90-108`; `SleepingTv.tsx` | `req-rf73-streams.spec.ts`, `HomeStreams.test.tsx` | — | — | — |
| UI-09 | RF-132 | Modo Cine | IMPL | `HomeStreams/index.tsx:46-48,215-236` | `req-rf132-modo-cine.spec.ts` | — | VM visual | — |
| UI-10 | RF-114 | Reglamento | DESACT | `app/reglamento/page.tsx` (Perseverancia `:182,208,271-280,325`; 50 partidas `:251`; 101 partidas `:263`; Platino 1 `:87`; sin DuoQ, sin invitados, sin Top 2) | `req-rf114…spec.ts`, `req-rf103…spec.ts` | Contradice las reglas vigentes en 7 puntos. | Func (tras las decisiones de §10) | P0 · B |
| UI-11 | RF-105, RF-127 | Términos y condiciones | VM | `app/terminos-y-condiciones/page.tsx` | `req-rf103…spec.ts` | Pendiente de revisión jurídica (C8–C10). | Jurídico | P2 · — |
| UI-12 | RF-106, RF-128 | Política de privacidad | VM | `app/politica-de-privacidad/page.tsx` | `req-rf103…spec.ts`, `publicPrivacy.test.ts` | Revisión jurídica; C2 (Riot ID de jugadores ajenos) pendiente. | Jurídico + Org | P2 · — |
| UI-13 | RF-104, RF-108 | Formulario de contacto y correo destinatario | PARC | `app/api/contact/route.ts`; `src/lib/contact/server.ts` (`CONTACT_ENABLED`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL`, `RESEND_API_KEY`) | `contact/route.test.ts`, `server.test.ts`, `shared.test.ts`, `req-rf104…spec.ts`, `req-rf108…spec.ts` | Envío real deshabilitado: Resend no está configurado (las variables no existen en `.env.local`; Vercel no verificable). Sin él, el canal de derechos de privacidad no opera. El rate limit es en memoria por instancia. | Conf (`docs/CONFIGURACION_CONTACTO.md`) | P1 · B |
| UI-14 | RF-102, RF-110 | Footer en español y aviso de Riot centralizado | IMPL | `src/components/Footer`, `RiotLegalNotice` | `Footer.test.tsx`, `req-rf102-footer.spec.ts` | — | — | — |
| UI-15 | RF-109 | Sin exposición de PUUID ni datos internos en APIs públicas | IMPL | `src/lib/publicDto.ts` | `publicPrivacy.test.ts` (20 rutas) | Las APIs siguen exponiendo Riot ID de jugadores ajenos (C2). | Org (C2) | P2 · B |

### 4.7. Administración (ADM)

| ID | RF | Descripción | Estado | Evidencia | Pruebas | Diferencia | Acción | Prio |
|---|---|---|---|---|---|---|---|---|
| ADM-01 | RF-62 | Autenticación de operaciones administrativas | IMPL | `src/lib/adminAuth.ts` (Bearer en tiempo constante, falla cerrado, secreto propio ≥ 32); `middleware.ts:5,32` (5 req/min admin) | `adminAuth.test.ts`, `middleware.test.ts` | Rate limit en memoria por instancia. | — | — |
| ADM-02 | — | Edición y corrección de participantes (alias, Twitch, región, estado, baja) | PEND | Solo SQL manual | — | No existe. | Func | P1 · M |
| ADM-03 | — | Actualizaciones manuales (reingesta, snapshot, depuración) | PARC | `scripts/ingest-matches.ps1`, `scripts/snapshot.ps1`, `/api/match-debug` | `ingest-matches/route.test.ts`, `match-debug/route.test.ts` | Requieren PowerShell y el secreto en el equipo del operador. | Documentar el runbook; opcional, un panel | P2 · B |
| ADM-04 | — | Configuración del torneo sin redeploy | PEND | Todo viene de `NEXT_PUBLIC_*` y constantes | — | Por diseño (build). | Evolutivo | P3 · M |
| ADM-05 | RF-120, RF-122 | Cierre: sorteos y resoluciones registradas | PARC | `scripts/admin/draw-record.mjs`, `constant-draw.mjs` (tabla `prize_draws`, inmutable) | `draw-record.test.ts`, `constantDraw.test.ts` | Solo CLI con `DRAW_DATABASE_URL`. Sin acta final ni congelamiento (RIOT-12). | Func (junto con PRZ-12) | P1 · M |

### 4.8. Ambientes (ENV)

| ID | RF | Descripción | Estado | Evidencia | Pruebas | Diferencia | Acción | Prio |
|---|---|---|---|---|---|---|---|---|
| ENV-01 | RF-84…RF-87 | Modo simulación `pnpm dev:mock` con panel, escenarios, reloj simulado y Twitch ficticio | IMPL | `scripts/dev-mock.mjs`; `src/mock/*`; `mocks/data/*` (25 perfiles) | `mockRoutes.test.ts`, `generate.test.ts`, `tests/e2e-mock/*` | — | — | — |
| ENV-02 | RF-88 | Aislamiento de la simulación (no llega a producción ni a la BD real) | IMPL | `src/mock/guard.ts` (exige `NODE_ENV=development` + `SOLOGAE_MOCK=1` + no Vercel); `instrumentation.ts`; `middleware.ts:12-13` | `guard.test.ts`, `req-rf88…spec.ts`, `pnpm mock:check-bundle` | — | — | — |
| ENV-03 | RF-101 | DEMO (`DEMO_MODE`): build de producción con datos ficticios, solo lectura, fecha fija (día 20/32) | PARC | Solo en `feature/sologae-demo` (`src/lib/demoGuard.ts`, `src/mock/demo.ts`, `docs/MODO_DEMO.md`) | `demoGuard.test.ts`, `demo.test.ts`, `demoRoutes.test.ts`, `tests/e2e-demo/req-rf101-demo.spec.ts` (en esa rama; **no ejecutadas en esta auditoría**) | No está integrada con los ciclos 4 y 5. Usa un canal real de Twitch ("flyypy") en lugar de un participante ficticio. Despliegue no verificable. | Integrar ramas; Org: consentimiento del streamer | P1 · M |
| ENV-04 | RF-113 | Avisos de datos simulados en la DEMO | PARC | `src/constants/dataSource.ts:5` (flags `false`) | `DataSourceNotice.test.tsx` | Se activan al integrar la DEMO. | Junto con ENV-03 | P2 · B |
| ENV-05 | — | Separación de la BD de desarrollo local y producción | NOVER | `.env.local` define `DATABASE_URL` hacia un host Neon (no se leyó su valor). Las pruebas y el build aislado usan hosts `.invalid`. | `neonTarget.test.ts` (solo para `test:db`) | Si es la base de producción, `pnpm dev` lee producción (y `/api/setup`, `/api/snapshot` o la ingesta escribirían en ella si se invocan con el secreto). | Org/Conf: confirmar y crear una rama Neon de desarrollo | P1 · B |
| ENV-06 | — | Configuración de Vercel (variables, cron, plan, dominio, último despliegue) | NOVER | `vercel.json` (1 cron diario) | — | Sin acceso. | Conf: revisar en el panel de Vercel | P0 · B |

### 4.9. Técnico no funcional (TEC)

| ID | RF | Descripción | Estado | Evidencia | Pruebas | Diferencia | Acción | Prio |
|---|---|---|---|---|---|---|---|---|
| TEC-01 | RF-51, RF-52 | Rendimiento (First Load JS) | PARC | Build aislado de esta auditoría: `/` 125 kB, `/ranking` 128 kB, `/stats` 140 kB, compartido 104 kB | — | Los objetivos de ~115 kB no se alcanzan; `/stats` es la página más pesada. | Optimización | P3 · M |
| TEC-02 | RF-81 | Caché del servidor acotada (500 entradas, TTL) | IMPL | `src/lib/serverCache.ts` | `serverCache.test.ts` | En memoria por instancia (no compartida entre instancias de Vercel). | — | — |
| TEC-03 | — | Rate limit de la API pública (60/min por IP) | PARC | `src/lib/rateLimit.ts`; `middleware.ts:32` | `rateLimit.test.ts` | En memoria por instancia: no es un límite global en serverless. | Evaluar un límite de plataforma | P3 · M |
| TEC-04 | — | Logging, monitoreo y alertas | PEND | Solo `console.error`; el reporte de la ingesta se devuelve en la respuesta del cron | — | Nadie se entera si el cron falla, la clave expira o la ingesta queda incompleta. | Func/Conf (alerta mínima: correo o webhook ante `incomplete`/errores) | P1 · B |
| TEC-05 | RF-60 | Dependencias sin vulnerabilidades conocidas | IMPL | `pnpm audit --prod`: "No known vulnerabilities found" (2026-12-19) | — | Next 16, ESLint 10 y TS 7 disponibles; `next lint` está deprecado. | Mantener; migrar fuera de `next lint` | P3 · M |

### 4.10. Tabla resumen

| Módulo | Implementados | Parciales | Pendientes | Otros estados | Total |
|---|---:|---:|---:|---:|---:|
| Configuración del torneo (CFG) | 5 | 2 | 1 | 0 | 8 |
| Participantes (PAR) | 4 | 4 | 1 | 3 (1 DESACT, 2 VM) | 12 |
| Ranking e integración Riot (RIOT) | 8 | 4 | 2 | 0 | 14 |
| Categorías y premios (PRZ) | 2 | 1 | 1 | 8 (5 DESACT, 3 DEC) | 12 |
| DuoQ y sanciones (DUO) | 2 | 2 | 1 | 1 (DESACT) | 6 |
| Páginas públicas (UI) | 8 | 2 | 0 | 5 (2 DESACT, 3 VM) | 15 |
| Administración (ADM) | 1 | 2 | 2 | 0 | 5 |
| Ambientes (ENV) | 2 | 2 | 0 | 2 (NOVER) | 6 |
| Técnico no funcional (TEC) | 2 | 2 | 1 | 0 | 5 |
| **Total** | **34** | **21** | **9** | **19** | **83** |

"Otros estados" suma 9 DESACT, 5 VM, 3 DEC y 2 NOVER.

### 4.11. Metodología del porcentaje de avance

- **Universo:** 83 requerimientos únicos de las tablas anteriores. Cada necesidad se cuenta una sola vez (p. ej. "pagos"
  solo en PAR-07, aunque también aparezca en Administración). Las funcionalidades ocultas o eliminadas (§3.2) **no**
  se cuentan.
- **Ponderación:** IMPL = 1 · VM = 0,75 (implementado, falta la confirmación manual) · PARC = 0,5 · DESACT = 0,5
  (existe, pero hay que cambiarlo) · PEND, DEC y NOVER = 0.
- **Cálculo:** (34 × 1 + 5 × 0,75 + 21 × 0,5 + 9 × 0,5) / 83 = 52,75 / 83 = **63,6 % ≈ 64 %**.
- **Estricto** (solo IMPL): 34 / 83 = **41 %**.
- **Advertencia:** el porcentaje mide cobertura funcional, **no preparación para producción**. Varios ítems con peso 0
  o 0,5 son bloqueantes (§11), y la mayoría de los IMPL todavía no está desplegada en `main`.

---

## 5. Comparación entre las reglas vigentes y la implementación

| Regla vigente | Implementación actual | Resultado |
|---|---|---|
| SoloGae 2, 15-ene-2027 00:00 → 15-feb-2027 incluido, America/Santiago | `OFFICIAL_EVENT_PERIOD` correcto; el periodo efectivo depende de variables de entorno no configuradas localmente | Coincide en código; falta configuración |
| Ranked SoloQ (420), multirregión, ranking unificado | Implementado | Coincide |
| Inscripción $15.000; pagos desde el 10-ene | Constantes y reglamento | Coincide |
| Invitados sin inscripción | No existe | **Falta** |
| Pozo = pagos recibidos antes del inicio | Variable global; sin ella, estimado con todos los activos | Parcial |
| Cuenta nueva o sin clasificar una temporada completa | Reglamento: nueva recomendada, o existente ≤ Platino 1, o principal con aprobación | **Contradice** (A3) |
| Sin Elo mínimo; máximo Maestro 100 LP | Reglamento coincide; revisión manual | Coincide (manual) |
| Revisión de la cuenta principal | Obligatoria y manual; no se guarda | Coincide |
| Sin cambios de cuenta de competición | Implícito; no está explícito | Falta texto |
| Estados activo / suspendido / retirado / descalificado | Existen en BD y UI; sin herramienta | Parcial |
| Top 1 = 50 %, solo ese premio | Implementado | Coincide |
| Top 2 = $30.000; acumula Racha/OTP/KDA, no Constante | No existe | **Falta** |
| El Constante $15.000, único ganador | Existe, con sorteo ante empate; excluye a los ganadores individuales; no excluye al Top 2 | **Contradice** parcialmente |
| Mejor racha; desempate: segunda racha → mayor KDA | Segunda racha → KDA **de la mejor racha** → compartido | Ambiguo (DEC) |
| Especialista sin mínimo | Mínimo de 50 partidas con el campeón | **Contradice** (A6) |
| Mejor KDA ≥ 100 partidas | ≥ 101 (">100") | **Contradice** (diferencia de 1) |
| Porcentajes de Racha/OTP/KDA | Saldo en tercios | No definido (DEC) |
| Perseverancia eliminada | Activa en código, `/stats` y reglamento | **Contradice** |
| DuoQ prohibido; alerta y revisión manual (VOD); 1 día de suspensión; los LP no se descuentan | Sin texto en el reglamento; coincidencias públicas sin alerta; las suspensiones excluyen partidas de las categorías; LP intactos | Falta texto y alerta; el efecto sobre LP coincide |
| Soporte de advertencias, suspensiones y descalificaciones | Esquema sí; herramienta no | Parcial |

### 5.1. Decisiones A1–A7 y B1–B7 del ciclo 5 frente a las reglas vigentes

| Punto | Resolución del ciclo 5 | Frente a las reglas vigentes |
|---|---|---|
| A1 Horas | 15-ene 00:00 → 16-feb 00:00 (exclusivo) | Coincide |
| A2 Elo | Sin mínimo; máximo Maestro 100 LP | Coincide |
| A3 Cuenta de competición | Nueva recomendada / existente ≤ Platino 1 / principal con aprobación | **Contradice**: la regla vigente exige cuenta nueva o sin clasificar durante una temporada completa |
| A4 Cuenta principal | Obligatoria, revisión manual | Coincide |
| A5 Servidores | Todos los compatibles | Coincide |
| A6 Especialista | Mínimo 50 | **Contradice**: sin mínimo |
| A7 Inscripción y pagos | Google Forms, pago antes del inicio, transferencia/PayPal | Coincide; **falta el caso de los invitados** |
| B1 Suspensiones | Las partidas iniciadas durante la suspensión no cuentan; LP según Riot | No contradice; **confirmar** que sigue vigente |
| B2 Acumulación | Campeón → Racha/OTP/KDA → Constante (excluye individuales) → Perseverancia | **Contradice** (Top 2, exclusiones, Perseverancia) |
| B3 Premio sin ganador | Se reparte entre Racha/OTP/KDA con ganador → Campeón → pendiente | No mencionado: **confirmar** |
| B4 Devoluciones | Total antes del inicio; ninguna después | No mencionado: se asume vigente |
| B5 Desempate del Campeón | Rango → división → LP → WR → victorias → resolución | No mencionado: se asume vigente; **definir para Top 2** |
| B6 Premio compartido | Solo Racha/OTP/KDA, división en pesos enteros | No mencionado: **confirmar** |
| B7 Perseverancia | Desempates definidos | **Obsoleto** (categoría eliminada) |

---

## 6. Estado de las pruebas

### 6.1. Comprobaciones ejecutadas en esta auditoría (2026-12-19, rama `feature/legal-y-contacto`, `669067a`)

| Comprobación | Resultado real |
|---|---|
| `pnpm typecheck` | OK (exit 0) |
| `pnpm lint` | OK, sin advertencias (aviso de deprecación de `next lint`) |
| `pnpm lint:e2e` | OK, sin advertencias |
| `pnpm test` (Vitest) | **86 archivos, 550/550 aprobadas**, 14 s |
| `pnpm build:isolated` (variables inertes, BD `.invalid`) | OK (exit 0). First Load JS en §4.9 TEC-01 |
| `pnpm exec playwright test` (headless, 1 worker, BD bloqueada `.invalid`, `E2E_DATABASE_URL` sin definir, `CONTACT_ENABLED=false`) | **149 aprobadas / 13 omitidas / 0 fallidas** (§6.4) |
| `pnpm audit --prod` | Sin vulnerabilidades conocidas |
| `pnpm outdated` | Actualizaciones menores disponibles; mayores: Next 16, ESLint 10, TS 7, Vitest 5 |

### 6.2. No ejecutado (con motivo)

| Suite | Motivo |
|---|---|
| `pnpm test:db` | Requiere `E2E_DATABASE_URL` (rama Neon `testing`). No está definida y conectarse no era necesario para auditar. |
| `pnpm test:e2e:mock` | Levanta otro servidor `next dev` que comparte `.next/`; se priorizó la suite E2E principal. Último resultado documentado: 45 aprobadas / 7 omitidas (ciclo 5). **No revalidado.** |
| `pnpm mock:check-bundle` | Depende de un build no aislado. Último resultado documentado: OK. **No revalidado.** |
| E2E de la DEMO (`tests/e2e-demo`) | Existe solo en `feature/sologae-demo`; no se cambió de rama. |

### 6.3. Cobertura y omisiones por diseño

- Las omisiones E2E son intencionales: pruebas `@db` sin base exclusiva y matrices de resolución que solo corren en
  escritorio (`smoke.spec.ts:47-69`, `req-rf04…:75,90`, `req-rf103…:86`, `req-rf28…:33`).
- **Sin cobertura:** congelamiento del ranking al cierre (no existe), Top 2, invitados, pagos reales, alerta de DuoQ,
  Twitch real, Riot real, cron real en Vercel.
- **Pruebas que fijan reglas desactualizadas** (deberán cambiar junto con el código): `challenges.test.ts` (50 y 101
  partidas), `prizeAllocation.test.ts` (Perseverancia y tercios), `prizePool.test.ts`, `PrizePoolRules.test.tsx`,
  `req-rf66-categorias-premios.spec.ts`, `req-rf114-reglamento-definitivo.spec.ts`, `req-ciclo3-desafios.spec.ts`,
  `statsConsistency.test.ts`.
- Los resultados históricos de los informes (149 E2E aprobadas en el ciclo 5) se tratan como **referencia**, no como
  evidencia vigente. La revalidación de §6.4 es la que cuenta.

### 6.4. Resultado E2E de esta auditoría

- **Resultado:** **149 aprobadas, 13 omitidas por diseño, 0 fallidas** (162 en total, desktop + mobile, 6,6 min,
  exit 0).
- Los `NeonDbError: fetch failed` del log del servidor de pruebas son esperados: confirman que la BD está bloqueada
  (host `.invalid`).
- El resultado coincide con el informe del ciclo 5, ahora **revalidado** sobre el código actual.
- **Alcance:** estas pruebas validan las reglas **del ciclo 5**. Que pasen no significa que se cumplan las reglas
  vigentes (§5).

---

## 7. Estado de la base de datos y migraciones

### 7.1. Esquema esperado (fuente: `app/api/setup/route.ts` y `scripts/sql/*.sql`)

| Tabla | Propósito | Notas |
|---|---|---|
| `participants` | Riot ID, alias, Twitch, `active`, `puuid`, `region`, `competition_status`, `prize_eligible`, `status_updated_at` | Sin columnas para invitado, pago, cuenta principal ni correo (por diseño de privacidad, salvo los pagos) |
| `rank_snapshots` | Rango diario (UNIQUE participante + fecha) | La línea base del primer día no se sobrescribe |
| `match_participants` | Partidas por participante con `participants_json` (los 10 jugadores) | UNIQUE (`match_id`, `participant_id`); índice (`participant_id`, `game_start_timestamp`) |
| `participant_sanctions` | warning, suspension, prize_forfeit, disqualification con periodo | Sin `created_by` ni auditoría |
| `prize_draws` | Sorteos y resoluciones (UNIQUE categoría + evento) | Inmutable por convención |
| `participant_sync_status` | RF-75 | **Migración pendiente** |

### 7.2. Migraciones

| Archivo | Testing (según los informes) | Producción |
|---|---|---|
| `2026-12-rf78-baseline.sql` | Propuesta (sin efecto en bases existentes) | NO VERIFICADO |
| `2026-12-rf02-participants-region.sql` | Aplicada (ciclo 2, RF-64) | **NO VERIFICADO**: necesaria para multirregión y para confirmar importaciones |
| `2026-12-rf71-participant-status.sql` | Aplicada (ciclo 2) | **NO VERIFICADO**: sin ella no hay estados, sanciones ni sorteos (el código lo tolera en silencio) |
| `2026-12-rf64-indexes.sql` | Aplicada (ciclo 2) | NO VERIFICADO (comprobar duplicados antes de crear el índice único CI) |
| `2026-12-rf75-participant-sync.sql` | **No aplicada** | **No aplicada** |

- **No se han creado migraciones para las reglas vigentes.** Top 2 y Perseverancia no requieren esquema; los
  invitados, los pagos y la alerta de DuoQ sí.
- `scripts/sql/reset-sologae2.sql` es un reinicio destructivo y manual con doble guarda. Si existen tablas que
  referencian `participants` (`participant_sanctions`, `participant_sync_status`), **aborta sin borrar** por su propia
  guarda. Hay que revisarlo antes de reutilizarlo para la limpieza previa al 15-ene.
- Hay dos fuentes de esquema (`/api/setup` y los `.sql`), cuya equivalencia controla
  `app/api/setup/schemaConsistency.test.ts` (aprobada).
- **Consultas:** en cada carga del ranking se consulta a Riot por participante (concurrencia 4) y se hacen 6 consultas
  SQL en paralelo. Con 15–20 participantes es holgado si hay clave de producción; con la clave de desarrollo, el CDN
  de 60 s y la caché de league de 120 s son la única protección.

---

## 8. Validaciones manuales pendientes

1. **Twitch real (RF-73/RF-132)** en el dominio de producción: `parent` correcto, inicio silenciado, autoplay en
   Chrome, Safari y Firefox, cambio de canal sin recarga, 16:9 en escritorio y móvil real, Modo Cine, estado vacío y
   participante que deja de transmitir.
2. **Importación con el CSV real de Google Forms**: encabezados, Riot ID con espacios y tildes, servidores escritos
   por los participantes, duplicados y verificación contra Riot.
3. **Riot real con clave de producción**: rangos multirregión (al menos LAS y una región de otro clúster), cuentas sin
   clasificar, Riot ID renombrado y partidas remake.
4. **Cron real en Vercel**: que se ejecute, que use `CRON_SECRET` y duración real frente a `maxDuration=300`.
5. **Visual con datos reales**: perfil (gráficos por día y hora, predicción), ranking móvil, `/stats` con las nuevas
   categorías.
6. **Formulario de contacto con Resend** (tras configurarlo): envío, límite y duplicado.
7. **Revisión jurídica** de términos y privacidad (C8–C10) y decisión C2.
8. **Elegibilidad de cada inscrito** (cuenta nueva o sin clasificar, Maestro 100 LP en la principal): proceso manual
   de la organización.
9. **DEMO** (al integrarla): fecha fija, avisos de datos simulados, bloqueo de escrituras y stream real autorizado.

---

## 9. Errores y deuda técnica

### 9.1. Errores técnicos (comportamiento incorrecto)

| # | Error | Evidencia | Prio |
|---|---|---|---|
| E1 | El ranking no se congela al cierre; los premios de Top 1 y Top 2 dependen del rango en vivo | `leaderboard/route.ts:201-210`, `snapshot/route.ts:35`, `usePrizeAllocation.ts:23` | P0 |
| E2 | El pozo estimado cuenta a todos los activos (incluirá a los invitados) | `prizePool.ts:113-119` | P1 |
| E3 | Coincidencias publicadas sin contexto ("MISMO EQUIPO") pueden insinuar DuoQ | `StatsPage/index.tsx:102-118` | P1 |
| E4 | El stream de Inicio muestra a cualquier participante `active=true` aunque esté descalificado, y aunque transmita otro juego | `twitch/live/route.ts:119-123` | P2 |
| E5 | El ritmo de la ingesta está fijo para la clave de desarrollo (1,3 s), lo que limita la capacidad diaria | `riotClient.ts:7` | P1 |
| E6 | La página `/admin/importar-participantes` es pública (la API sí está protegida); conviene `noindex` u ocultarla | build: `○ /admin/importar-participantes` | P3 |

### 9.2. Deuda técnica

- Marcador `"RETIRADO"` en `twitch_username`, columna `active` y `competition_status` conviven con significados
  solapados.
- Asignación de premios en el cliente (decisión del ciclo 5), porque el rango solo llega por `/api/leaderboard`. Para
  el resultado final debería existir una versión en el servidor con datos congelados.
- Caché y rate limit en memoria por instancia (Vercel serverless).
- `next lint` deprecado; Next 16 disponible (migración mayor, no urgente).
- Componente `StatsPage` (Tops, días, coincidencias) mezclado con Desafíos en `/stats`: 140 kB, la página más pesada.
- Dos ramas con trabajo no integrado (DEMO y legal) que comparten archivos.
- Commits con mensaje "." dificultan la trazabilidad.
- `.env.example` desactualizado (periodo de pruebas; faltan `ADMIN_IMPORT_SECRET`, `CONTACT_*`,
  `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS`, `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`).
- Código muerto o condicional: `HomeHiddenSections`, `/live`, `RightPanel` y `parseContactChannel` (`@deprecated`). Se
  mantienen por decisión; revisar al cerrar la edición.

### 9.3. Escalabilidad (15–20 participantes y más)

- **Ingesta:** con ~8 partidas diarias por persona y 20 personas salen unas 160 llamadas de detalle + 20–40 de listado,
  cerca del techo de unas 200 por ejecución con el ritmo actual. Con 30 personas o días intensos quedarán pendientes
  que esperan 24 h. Las partidas compartidas entre participantes se piden una sola vez, lo que ayuda.
- **Ranking en vivo:** 2–3 llamadas a Riot por participante por cada recálculo (cada 60–120 s gracias al CDN y la
  caché). Escala bien con clave de producción.
- **BD:** volumen bajo (unas 5.000 filas de partidas en 32 días); los índices existentes bastan.

---

## 10. Decisiones funcionales pendientes (para la organización)

| # | Decisión | Contexto | Bloquea |
|---|---|---|---|
| O1 | **Porcentajes del pozo** para Mejor Racha, Especialista y Mejor KDA (¿partes iguales del saldo tras 50 % + $30.000 + $15.000?) | PRZ-09 | PRZ-02, UI-06, UI-10 |
| O2 | **Pozo mínimo**: con menos de 6 pagos el saldo es negativo. ¿Qué se hace (prioridad de pago, reducir montos fijos)? | PRZ-09 | Distribución |
| O3 | **Top 2**: ¿mismo desempate que el Campeón (B5)? ¿Qué pasa si no hay Top 2 elegible o si el Top 1 queda descalificado al cierre? | PRZ-02 | PRZ-02 |
| O4 | **El Constante**: ¿sigue excluyendo a los ganadores de Racha, OTP y KDA? ¿Se mantiene el criterio de "días con ≥ 3 partidas válidas" y el sorteo ante empate? | PRZ-03 | PRZ-03, PRZ-08 |
| O5 | **Mejor racha, "mayor KDA"**: ¿KDA del torneo completo o KDA durante la racha (como hoy)? ¿Y si el empate persiste: compartido o sorteo? | PRZ-04 | PRZ-04 |
| O6 | **Especialista**: confirmar desempates (WR → KDA con ese campeón → compartido) ahora que no hay mínimo. Sin mínimo, un WR del 100 % con pocas partidas puede ganar el desempate. | PRZ-05 | PRZ-05 |
| O7 | **Mejor KDA**: confirmar "≥ 100" (antes ">100") y el desempate por partidas perfectas | PRZ-06 | PRZ-06 |
| O8 | **Redistribución sin ganador (B3) y premios compartidos (B6)**: ¿siguen vigentes? ¿Aplican a Top 2? | PRZ-10 | Montos finales |
| O9 | **ELIMINADO (2026-12-19)**: sin gestión de pagos ni invitados; todo participante confirmado aporta al pozo. Ver `docs/PLANIFICACION_CICLOS_7_9.md` §2.1 |
| O10 | **Cuenta de competición**: ¿se elimina la vía "existente ≤ Platino 1" y "principal con aprobación"? | PAR-09 | Reglamento |
| O11 | **Captura del rango final**: definir el momento oficial (p. ej. primera lectura tras 16-feb 00:00, una vez terminadas las partidas iniciadas antes del cierre) y qué pasa con partidas iniciadas después del cierre que cambian LP antes de la captura | RIOT-12 | P0 técnico |
| O12 | **Suspensiones (B1)**: ¿se mantiene que las partidas iniciadas durante una suspensión no cuenten para categorías ni totales? ¿El estado `suspended` debe tener algún efecto adicional? | DUO-04, PAR-08 | — |
| O13 | **Coincidencias**: ¿públicas, privadas o eliminadas de `/stats`? ¿Qué umbral genera alerta (p. ej. N partidas en el mismo equipo en X días)? | DUO-01/02 | DUO-02 |
| O14 | **DEMO**: ¿se mantendrá y desplegará? ¿Hay consentimiento del streamer real usado? | ENV-03 | Integración |
| O15 | **Estrategia de ramas**: ¿qué rama es producción (`main`) y en qué orden se integran `feature/legal-y-contacto` y `feature/sologae-demo`? | §2 | Despliegue |
| O16 | **Base de datos local**: confirmar si `.env.local` apunta a producción y autorizar una rama Neon de desarrollo | ENV-05 | Seguridad |
| O17 | Pendientes legales heredados: C2 (Riot ID de jugadores ajenos), C3 (plazos de conservación), C8–C10 (revisión jurídica) y C6/C7 (torneo pagado con menos de 20 participantes frente a la política de Riot, que puede afectar la aprobación de la clave de producción) | `docs/PENDIENTES_LEGALES.md` | RIOT-13 (riesgo) |

---

## 11. Riesgos para el inicio y la operación del torneo (32 días)

| # | Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|---|
| R1 | **Sin clave de producción de Riot** al 15-ene: la clave de desarrollo expira cada 24 h y obliga a renovarla y redeployar a diario | Alta | Crítico | Solicitarla ya (plazo de revisión externo); verificar el dominio con `riot.txt` |
| R2 | **Ranking no congelado**: ganadores incorrectos o disputables | Alta | Crítico | E1 + O11 |
| R3 | **Producción desplegada desde `main` atrasada** (sin ciclos 1–5) | Alta (si Vercel usa `main`) | Crítico | O15; integrar y desplegar con antelación |
| R4 | **Reglas publicadas distintas de las vigentes** (Perseverancia, mínimos, Top 2, DuoQ) | Segura | Alto (reclamos) | Ciclo de reglas antes del 10-ene |
| R5 | **Migraciones RF-02/RF-71 ausentes en producción**: todos en LA2, sin estados ni sanciones, sin aviso | Media | Alto | Verificar el esquema de producción (solo lectura) y migrar con respaldo |
| R6 | **Variables de Vercel** con fechas de pruebas: la ingesta y los cálculos usarían otro periodo | Media | Crítico | Configurar y redeployar; prueba de humo |
| R7 | **Snapshots dependientes de un PC con Windows**: se pierde la línea base del 15-ene y el "LP hoy" | Media | Medio | Automatizar |
| R8 | **Ingesta diaria única**: datos con hasta 24 h de atraso; pendientes que se acumulan | Media | Medio | Más ejecuciones; ritmo acorde con la clave |
| R9 | **Fallos silenciosos** (cron, clave, Twitch) sin alertas | Media | Alto | TEC-04 |
| R10 | **Operación administrativa por SQL en producción** (sanciones, estados, correcciones) | Alta | Medio-alto | Herramienta mínima o runbook SQL revisado |
| R11 | **Pozo mostrado incorrecto** (estimado con invitados) | Media | Medio | Configurar los pagos confirmados al inicio; invitados |
| R12 | **Política de Riot** para torneos pagados con menos de 20 participantes | Media | Alto | O17; revisar antes de solicitar la clave |

**Bloqueantes P0 para iniciar el torneo:** R1, R2, R3, R4, R5 (verificación), R6 y la definición de O1, O3, O4, O5,
O9 y O11.

---

## 12. Backlog priorizado

### P0 — Bloqueante

| # | Ítem | Tipo | Complejidad | IDs |
|---|---|---|---|---|
| 1 | Solicitar la API Key de producción y verificar el dominio (`public/riot.txt`) | Conf (externa) | Baja (plazo externo) | RIOT-13 |
| 2 | Definir la estrategia de ramas e integrar a `main`; desplegar | Conf / Org | Media | §2, O15 |
| 3 | Configurar Vercel: `NEXT_PUBLIC_EVENT_*`, secretos, `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS`; revisar el plan y el cron | Conf | Baja | CFG-01, ENV-06 |
| 4 | Verificar el esquema de producción (solo lectura) y aplicar RF-02/RF-71/RF-64/RF-75 con respaldo y autorización | Conf | Baja | CFG-04, §7 |
| 5 | Tomar las decisiones O1, O3, O4, O5, O6, O7, O9, O10 y O11 | Org | — | §10 |
| 6 | Congelar el ranking final (snapshot de cierre + uso del congelado tras el fin en ranking y asignación) | Err | Media | RIOT-12, PRZ-12 |
| 7 | Actualizar las categorías: quitar Perseverancia, agregar Top 2, Especialista sin mínimo, KDA ≥ 100, exclusiones de El Constante, porcentajes | Func | Media | PRZ-02…09, UI-06 |
| 8 | Actualizar el reglamento: cuentas, DuoQ, invitados, sin cambio de cuenta, categorías | Func | Baja | UI-10, PAR-09, PAR-12, DUO-06 |

### P1 — Antes del lanzamiento oficial

| # | Ítem | Tipo | Complejidad | IDs |
|---|---|---|---|---|
| 9 | **ELIMINADO (2026-12-19)**: sin gestión de pagos ni invitados; todo participante confirmado aporta al pozo. Ver `docs/PLANIFICACION_CICLOS_7_9.md` §2.1 |
| 10 | Automatizar los snapshots y aumentar la frecuencia de la ingesta; ajustar el ritmo a la clave de producción | Func / Conf | Media | RIOT-08, RIOT-10, RIOT-11 |
| 11 | Alertas mínimas (ingesta incompleta o con errores, 401/403 de Riot) | Func | Baja | TEC-04 |
| 12 | Herramienta mínima de administración: estados, sanciones y corrección de participantes (o runbook SQL revisado) | Func | Media | ADM-02, DUO-03, PAR-08 |
| 13 | Mapeo de encabezados del Google Forms real y prueba con su exportación | Func / VM | Baja | PAR-06 |
| 14 | Coincidencias: decidir la visibilidad y ajustar la UI | Org / Func | Baja | DUO-01, E3 |
| 15 | Configurar Resend (contacto) | Conf | Baja | UI-13 |
| 16 | Validación manual de Twitch en producción | VM | Baja | UI-07 |
| 17 | Confirmar la BD local y crear una rama Neon de desarrollo | Conf | Baja | ENV-05 |
| 18 | Integrar la DEMO (si se mantiene) | Func | Media | ENV-03, ENV-04 |
| 19 | Confirmar B1, B3 y B6 (O8, O12) | Org | — | PRZ-10, DUO-04 |
| 20 | Acta y cálculo final de ganadores en el servidor | Func | Media | PRZ-12, ADM-05 |

### P2 — Mejora importante

- Alerta privada de DuoQ con umbral (DUO-02) · Twitch: filtrar por estado competitivo y juego (E4) · Eliminar el
  marcador "RETIRADO" (PAR-03) · Runbook y panel de reingesta (ADM-03) · Decisiones legales C2/C3 y revisión jurídica
  (UI-11, UI-12, UI-15) · Avisos de la DEMO (ENV-04).

### P3 — Opcional / evolutivo

- Configuración sin redeploy (ADM-04) · Rendimiento de `/stats` (TEC-01) · Rate limit global (TEC-03) · Migrar a
  Next 16 y ESLint CLI (TEC-05) · `noindex` del importador (E6) · Página de ediciones históricas (no existe;
  `RETENCION_HISTORICA.md`) · Reactivar `/live`.

---

## 13. Propuesta para los siguientes ciclos de desarrollo

> Actualizada el 2026-12-19 con el reordenamiento aprobado (detalle y trazabilidad: `docs/PLANIFICACION_CICLOS.md`).

| Ciclo | Objetivo | Contenido | Estado / condición de entrada |
|---|---|---|---|
| **0 — Organización y configuración** (inmediato, sin código) | Destrabar los bloqueos externos | Clave de Riot de producción; estrategia de ramas; revisión del panel de Vercel y del esquema de producción (solo lectura) | Ninguna |
| **6 — Reglas vigentes** | Que el sitio refleje SoloGae 2 | Reglamento, premios y cierre del torneo (RF-C6-01…16) | Completado (pendiente `test:db` y Riot real) |
| **7 — Automatización y estabilidad operativa** | Operar 32 días sin intervención diaria | Worker de Cloudflare, `/api/jobs/*`, lease, capturas cada 30 min, línea base, pozo congelado, cliente de Riot, alertas, scripts administrativos (RF-C7-01…11) | **Completado en código**; activación manual antes del 15-ene |
| **8 — Streaming multiplataforma y Multistream** | Twitch, Kick y YouTube; `/multistream` | CSV con enlace, `stream_url`, detección de plataforma (RF-C8-01…03) y RF-MS-01…16 | Ciclo 6; credenciales de Kick y YouTube |
| **9 — Integración y salida a producción** | Producción lista para el 15-ene | Ramas, migraciones con respaldo (ciclos 6 y 7), `test:db`, Riot real, ensayo general, activar crons (RF-C9-01…07) | Ciclos 6 y 7; clave de producción |
| **10 — Panel administrativo** | Operar sin scripts ni SQL manual | Panel privado, autenticación, participantes, estados, advertencias, suspensiones, descalificaciones, historial, DuoQ (RF-C10-01…09). **Sin pagos ni invitados** | Ciclos 6 y 7 |
| Post-torneo | Cierre y evolutivos | Acta de ganadores, retención histórica, rendimiento, Next 16 | — |

**Fecha crítica:** el torneo comienza el **15-ene-2027 00:00** (hora de Chile). Antes deben estar aplicadas las
migraciones del ciclo 7, configurados los secretos y activados los Cron Triggers del Worker (`docs/CLOUDFLARE_SCHEDULER.md` §10).

---

## 14. Checklist de preparación para producción

**Riot y datos**
- [ ] API Key de producción aprobada y configurada en Vercel (`RIOT_API_KEY`)
- [ ] Dominio verificado (`public/riot.txt`)
- [ ] Ritmo de la ingesta ajustado al límite de la clave de producción
- [ ] Ranking final congelado al cierre (implementado y probado)
- [ ] Snapshots automatizados (línea base del 15-ene garantizada)
- [ ] Ingesta con la frecuencia acordada; prueba real de duración frente a `maxDuration`

**Configuración y despliegue**
- [ ] Rama de producción definida e integrada; despliegue verificado
- [ ] `NEXT_PUBLIC_EVENT_NAME`, `NEXT_PUBLIC_EVENT_START=2027-01-15T00:00:00-03:00` y
      `NEXT_PUBLIC_EVENT_END=2027-02-16T00:00:00-03:00` en Vercel, más un redeploy
- [ ] `SNAPSHOT_SECRET`, `CRON_SECRET` y `ADMIN_IMPORT_SECRET` (distintos, ≥ 32) en Vercel
- [ ] `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` y `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS`
- [ ] `CONTACT_ENABLED`, `CONTACT_TO_EMAIL`, `CONTACT_FROM_EMAIL` y `RESEND_API_KEY` (dominio de envío verificado)
- [ ] Pagos confirmados (variable o registro) cargados antes del 15-ene 00:00
- [ ] `.env.example` actualizado

**Base de datos**
- [ ] Respaldo de producción antes de migrar
- [ ] RF-78, RF-02, RF-71, RF-64 y RF-75 aplicadas (más las nuevas de invitados y pagos)
- [ ] Datos de prueba limpiados (reset revisado) y participantes reales importados y verificados contra Riot
- [ ] Desarrollo local apuntando a una rama Neon que no sea producción

**Reglas y contenido**
- [ ] Decisiones O1–O11 registradas
- [ ] Categorías actualizadas (sin Perseverancia, con Top 2) y pruebas verdes
- [ ] Reglamento con cuentas, DuoQ, invitados y sin cambio de cuenta
- [ ] Revisión jurídica de términos y privacidad (o aceptación explícita del riesgo)

**Operación**
- [ ] Alertas de ingesta y Riot activas
- [ ] Procedimiento (o herramienta) para estados, sanciones y correcciones
- [ ] Procedimiento de cierre: captura final, sorteos (`draw-record.mjs`), acta de ganadores
- [ ] Validaciones manuales de §8 completadas
- [ ] `pnpm validate` en verde sobre la rama final
