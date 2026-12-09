# Tareas pendientes — SoloGae

Cola de requerimientos para ejecución autónoma. Ver flujo en `CLAUDE.md` y reglas en `docs/REGLAS_DESARROLLO.md`.

**Estados:** `PENDIENTE` · `EN PROGRESO` · `COMPLETADO` · `PARCIALMENTE COMPLETADO` · `YA IMPLEMENTADO Y VALIDADO` · `BLOQUEADO` · `PENDIENTE DE DEFINICIÓN`

> Ciclo iniciado 2026-12-06 sobre la rama `feature/automated-development-workflow` (base: commit `6b40a73`, árbol limpio).
> Ciclo cerrado 2026-12-06: ver informe final en `docs/INFORME_EJECUCION.md`.
> El detalle de cada requerimiento (cambios, pruebas, evidencias) está en `docs/INFORME_EJECUCION.md`.

## Resumen

| # | ID | Título | Prioridad | Depende de | Estado inicial (auditoría) | Estado |
|---|---|---|---|---|---|---|
| 1 | RF-09 | Parametrización del evento | Alta | — | Parcial: fechas/nombre por env; "SOLOGAE 2" fijo en ranking/stats; $10.000 fijo | COMPLETADO (hora exacta y fin inclusivo: PENDIENTE DE DEFINICIÓN) |
| 2 | RF-02 | Participantes multirregión | Alta | — | Pendiente: LA2/AMERICAS fijos en 7 archivos | COMPLETADO (migración propuesta, no ejecutada) |
| 3 | RF-03 | Ranking unificado | Alta | RF-02 | Parcial: un solo ranking, pero filtro solo "LAS" y posición recalculada al filtrar | COMPLETADO |
| 4 | RF-04 | Importador CSV | Alta | RF-02 | Pendiente: no existe | COMPLETADO (confirmar requiere aplicar la migración de RF-02) |
| 5 | RF-58 | Histórico desde partidas | Alta | — | Pendiente: la tendencia del perfil solo usa `rank_snapshots` | COMPLETADO |
| 6 | RF-59 | Gráficos por hora/día | Alta | RF-58 | Pendiente | COMPLETADO |
| 7 | RF-11 | Categorías de premios | Alta | RF-09 | Pendiente: no hay categorías en el código | COMPLETADO (Especialista: PENDIENTE DE DEFINICIÓN) |
| 8 | RF-12 | Quitar Mayor Progresión | Alta | RF-11 | No existe como premio en el código actual (verificar) | YA IMPLEMENTADO Y VALIDADO |
| 9 | RF-13 | Mejor KDA | Alta | RF-11 | Parcial: 3 cálculos de KDA distintos; sin categoría | PARCIALMENTE COMPLETADO (mínimo y desempate: PENDIENTE DE DEFINICIÓN) |
| 10 | RF-14 | Quitar 5v5 de premios | Alta | RF-11 | No existe como premio; sección Torneos ya oculta (verificar) | YA IMPLEMENTADO Y VALIDADO |
| 11 | RF-15 | Pozo dinámico | Alta | RF-09, RF-11 | Pendiente: $10.000 × activos, sin distribución | COMPLETADO |
| 12 | RF-16 | Dos categorías por anunciar | Media | RF-11 | Pendiente | COMPLETADO |
| 13 | RF-17 | Progreso por categoría | Alta | RF-13, RF-15 | Pendiente | COMPLETADO |
| 14 | RF-19 | Página de desafíos | Alta | RF-11…RF-17 | Pendiente: /stats muestra Tops/Días/Coincidencias | COMPLETADO |
| 15 | RF-25 | Simplificación de textos | Media | — | Parcial (limpieza previa en commit 0a82372) | COMPLETADO |
| 16 | RF-27 | Páginas legales homogéneas | Media-Alta | — | Pendiente | YA IMPLEMENTADO Y VALIDADO |
| 17 | RF-29 | Referencias obsoletas | Media | RF-09 | Parcial | COMPLETADO |
| 18 | RF-28 | Revisión responsive | Alta | Fases 1–4 | Pendiente | COMPLETADO |
| 19 | RF-51 | Optimizar inicio | Media | — | 121 kB First Load JS (objetivo ~115) | PARCIALMENTE COMPLETADO |
| 20 | RF-52 | Optimizar ranking | Media | RF-03 | 126 kB First Load JS | PARCIALMENTE COMPLETADO |
| 21 | RF-55 | Pruebas integrales | Alta | todos | Línea base: 168 unit / 10 E2E | COMPLETADO |
| 22 | RF-56 | Evidencias visuales | Media | todos | — | COMPLETADO |
| 23 | RF-57 | Auditoría final | Alta | todos | — | COMPLETADO (hallazgo Crítico de dependencias sin resolver) |

## Agrupación y orden de ejecución

1. **Grupo A — Datos y regiones:** RF-09 → RF-02 → RF-03 → RF-04.
2. **Grupo B — Histórico:** RF-58 → RF-59.
3. **Grupo C — Premios:** RF-11 + RF-12 + RF-14 + RF-16 (configuración central) → RF-13 → RF-15 → RF-17 → RF-19.
4. **Grupo D — UI:** RF-25 + RF-29 (textos) → RF-27 → RF-28.
5. **Grupo E — Rendimiento:** RF-51, RF-52.
6. **Grupo F — Cierre:** RF-55 → RF-56 → RF-57.

## Decisiones pendientes conocidas (no se inventan)

- **Especialista:** el código no tiene un criterio de "puntuación con un mismo campeón". Se deja la categoría con premio y criterio *pendiente de confirmación*.
- **Mejor KDA:** mínimo de partidas y desempate → parametrizados, sin valor oficial.
- **Mejor racha:** desempate → sin regla oficial (empates se muestran compartidos).
- **Fechas SoloGae 2:** 15-ene-2027 a 15-feb-2027 sin hora definida, y no se sabe si el 15-feb está incluido → se documentan las opciones, no se cambian las variables de entorno.
- **Pagos confirmados:** no hay mecanismo → pozo *estimado* salvo que la administración configure la cantidad de pagos confirmados.

## Plantilla de requerimiento

```markdown
### REQ-001 — <título corto>

- **Estado:** PENDIENTE
- **Prioridad:** Alta | Media | Baja
- **Depende de:** — | REQ-00X
- **Páginas / rutas afectadas:** /ranking, /api/...
- **Requiere base de datos real:** No | Sí (→ necesita E2E_DATABASE_URL)

**Descripción** / **Criterios de aceptación** / **Fuera de alcance** / **Notas**
```

---

# Ciclo 2 — SoloGae 2 (iniciado 2026-12-06)

> Rama `feature/automated-development-workflow`, sobre los cambios sin commit del ciclo 1 (se conservan).
> Autorizaciones excepcionales: escritura/migración **solo** en la rama Neon `testing` verificada (RF-64) y actualización de dependencias por seguridad (RF-60).
> Detalle de cada requerimiento en `docs/INFORME_EJECUCION.md` → sección "Ciclo 2".

| # | ID | Título | Prioridad | Depende de | Estado |
|---|---|---|---|---|---|
| 1 | RF-64 | Revisión del código y pruebas reales en Neon testing | Alta | — | COMPLETADO |
| 2 | RF-60 | Actualización de seguridad de Next.js y dependencias | Crítica | — | COMPLETADO |
| 3 | RF-62 | Seguridad del importador CSV | Alta | RF-64 | COMPLETADO |
| 4 | RF-61 | Unificación del cálculo de KDA | Alta | — | COMPLETADO |
| 5 | RF-63 | Validación del histórico de rendimiento | Alta | RF-61 | COMPLETADO |
| 6 | RF-66 | Premio Especialista (OTP) | Alta | RF-61 | COMPLETADO |
| 7 | RF-68 | Registro de partidas con KDA perfecto | Alta | RF-61 | COMPLETADO |
| 8 | RF-67 | Premio Mejor KDA | Alta | RF-61, RF-68 | COMPLETADO |
| 9 | RF-69 | Premio Mejor Racha | Alta | RF-61, RF-68 | COMPLETADO |
| 10 | RF-71 | Conducta competitiva y estados administrativos | Alta | — | COMPLETADO |
| 11 | RF-70 | Premio a la Perseverancia | Alta | RF-71 | COMPLETADO |
| 12 | RF-72 | Premio El Constante | Alta | RF-71 | COMPLETADO |
| 13 | RF-73 | Sección interactiva de streams en Inicio | Alta | — | COMPLETADO (revisión manual con Twitch real pendiente) |
| 14 | RF-74 | Estado vacío de streams (TV durmiendo) | Media | RF-73 | COMPLETADO |
| 15 | RF-65 | Validación final del segundo ciclo | Alta | todos | COMPLETADO |

## Distribución oficial confirmada (SoloGae 2)

| Categoría | Premio |
|---|---|
| Campeón general | 50 % del pozo |
| Especialista (OTP) | 1/3 del restante |
| Mejor KDA | 1/3 del restante |
| Mejor Racha | 1/3 del restante |
| Perseverancia | $15.000 |
| El Constante | $15.000 |

Restante = pozo − Campeón − Perseverancia − El Constante. Pozo = pagos confirmados × $15.000 (si no hay cantidad confirmada → *estimado*).

## Criterios confirmados (resumen; texto completo en el pedido del ciclo 2)

- **Especialista:** máx. victorias con un mismo campeón → WR con ese campeón → KDA acumulado con ese campeón → empate compartido.
- **KDA perfecto (partida):** `deaths === 0 && kills + assists >= 1`, sin importar el resultado.
- **Mejor KDA:** KDA acumulado, requiere **> 100** partidas válidas (101+), desempate: más partidas perfectas → empate compartido.
- **Mejor Racha:** mejor racha → segunda mejor racha (bloque distinto) → KDA acumulado de la mejor racha (si hay varias de igual longitud máxima, la de mayor KDA) → empate compartido. Remakes ni suman ni cortan.
- **Perseverancia:** penúltimo del ranking final entre elegibles (>100 partidas, ≥5 en los últimos 7 días del torneo, no retirado, no descalificado, sin pérdida de premios). <2 elegibles → sin ganador. Empate → pendiente administrativo.
- **El Constante:** máx. días (America/Santiago) con ≥3 partidas válidas. Empate → sorteo administrativo al cierre, registrado (no aleatorio en cada consulta).

## Pendiente de definición (ciclo 2, no se inventa)

- Hora exacta de inicio/cierre y si el 15-feb-2027 está incluido.
- Acumulación de varios premios por una misma persona, redistribución de premios sin ganador, empates definitivos fuera de los criterios.
- Efecto de una suspensión sobre partidas ya jugadas o jugadas durante la suspensión.

---

# Ciclo de simulación (RF-84 … RF-89)

> Ciclo independiente iniciado y cerrado el 2026-12-06 en la rama `feature/automated-development-workflow`.
> Guía de uso: `docs/MODO_SIMULACION.md`. Detalle y validaciones: `docs/INFORME_EJECUCION.md` (sección "Ciclo de simulación").

| # | ID | Título | Prioridad | Depende de | Estado |
|---|---|---|---|---|---|
| 1 | RF-85 | Carpeta `mocks/` y generador reproducible (`pnpm mock:generate`) | Alta | — | COMPLETADO |
| 2 | RF-84 | `pnpm dev:mock` con capa de datos alternativa e indicador MODO SIMULACIÓN | Alta | RF-85 | COMPLETADO |
| 3 | RF-88 | Aislamiento y seguridad del modo simulación | Alta (obligatorio) | RF-84 | COMPLETADO |
| 4 | RF-86 | Panel flotante de simulación (fecha, escenarios, Twitch, pozo, administración) | Alta | RF-84 | COMPLETADO |
| 5 | RF-87 | Streams simulados sin Twitch | Media | RF-84, RF-86 | COMPLETADO (revisión manual del reproductor oficial de Twitch sigue pendiente, fuera de la simulación) |
| 6 | RF-89 | Validación completa en modo simulación | Alta | todos | COMPLETADO |

---

# Tercer ciclo autónomo (RF-75 … RF-83, RF-90 … RF-96)

> Iniciado el 2026-12-07 en la rama `feature/automated-development-workflow`, sobre los cambios sin commit de los ciclos 2 y de simulación.
> Orden: primero las correcciones observadas en la revisión manual del modo simulación (fase 1), luego los hallazgos técnicos (fase 2). Todo debe funcionar también con `pnpm dev:mock` (fase 3).
> Detalle por requerimiento: `docs/INFORME_EJECUCION.md`, sección "Tercer ciclo".

| # | ID | Título | Prioridad | Depende de | Estado |
|---|---|---|---|---|---|
| 1 | RF-90 | Iconos de campeones en Especialista (OTP) | Alta | — | COMPLETADO |
| 2 | RF-91 | Descripciones breves + tooltip de reglas por categoría | Alta | — | COMPLETADO |
| 3 | RF-93 | Diseño homogéneo de las tarjetas de premios (3 × 2) | Media-Alta | RF-91 | COMPLETADO |
| 4 | RF-94 | Textos truncados en las clasificaciones | Media-Alta | RF-90, RF-93 | COMPLETADO |
| 5 | RF-95 | Tarjeta de Perseverancia compacta | Media-Alta | RF-91 | COMPLETADO |
| 6 | RF-96 | Elegibilidad provisional de Perseverancia por fase del torneo | Alta | RF-95 | COMPLETADO |
| 7 | RF-92 | Descalificados / retirados / sin derecho en clasificaciones de premios | Alta | — | COMPLETADO |
| 8 | RF-83 | Fechas y horas del perfil en America/Santiago | Media-Alta | — | COMPLETADO |
| 9 | RF-76 | Unificar win rate y rachas | Alta | — | COMPLETADO |
| 10 | RF-75 | Última sincronización individual | Alta | — | COMPLETADO |
| 11 | RF-79 | Reutilizar el PUUID almacenado | Alta | — | COMPLETADO |
| 12 | RF-77 | Consultas a la API de espectador | Media | RF-92 | COMPLETADO |
| 13 | RF-80 | Intervalo de predicción de 7 días | Media | RF-83 | COMPLETADO |
| 14 | RF-81 | Límite de la caché del servidor | Alta | — | COMPLETADO |
| 15 | RF-82 | Optimizar consultas del ranking | Alta | RF-76 | COMPLETADO |
| 16 | RF-78 | Consistencia del esquema de base de datos | Media-Alta | RF-75 | COMPLETADO (migraciones propuestas, no aplicadas) |
| 17 | — | Validación integral final del tercer ciclo | Alta | todos | COMPLETADO |

---

# Ciclo 4 — Páginas informativas, contacto, privacidad y presentación (RF-102 … RF-113)

> Iniciado el 2026-12-08 en la rama `feature/legal-y-contacto` (base: commit `b3bc8e1`; único cambio previo sin commit: `.gitignore`).
> Línea base real de esta rama: **no** contiene `DEMO_MODE` ni los cambios de RF-101 (viven en `feature/sologae-demo`).
> Detalle: `docs/INFORME_EJECUCION.md` → "Ciclo 4". Pendientes administrativos/jurídicos: `docs/PENDIENTES_LEGALES.md`.

| # | ID | Título | Prioridad | Depende de | Estado |
|---|---|---|---|---|---|
| 1 | RF-102 | Simplificar el footer (aviso de Riot centralizado) | Alta | — | COMPLETADO |
| 2 | RF-103 | Reestructurar el reglamento | Alta | — | COMPLETADO (decisiones administrativas pendientes) |
| 3 | RF-105 | Reestructurar términos y condiciones | Alta | RF-102 | COMPLETADO (sujeto a revisión jurídica) |
| 4 | RF-106 | Reestructurar política de privacidad | Alta | — | COMPLETADO (sujeto a revisión jurídica) |
| 5 | RF-104 | Formulario de contacto + `POST /api/contact` | Alta | — | COMPLETADO (envío real deshabilitado hasta configurar Resend) |
| 6 | RF-108 | Corregir enlaces de contacto | Alta | RF-104 | COMPLETADO |
| 7 | RF-109 | Auditoría de exposición de datos en API públicas | Alta | — | COMPLETADO (PUUID retirado de 6 rutas) |
| 8 | RF-110 | Unificar textos en español | Media-Alta | — | COMPLETADO |
| 9 | RF-111 | Simplificar fechas y horarios | Media | — | COMPLETADO |
| 10 | RF-112 | Simplificar explicación del pozo | Media | — | COMPLETADO |
| 11 | RF-113 | Preparar diferenciación de datos simulados (DEMO) | Media-Alta | — | COMPLETADO (activación en DEMO: pendiente de integración) |
| 12 | RF-107 | Coherencia y revisión visual integral | Media-Alta | todos | COMPLETADO |
| 13 | — | Validación final | Alta | todos | COMPLETADO |

---

# Ciclo 5 — Reglamento definitivo, asignación de premios y Modo Cine (RF-114 … RF-132)

> 2026-12-08, rama `feature/legal-y-contacto` (sin commit). Implementa las decisiones confirmadas por la
> organización. Detalle: `docs/INFORME_EJECUCION.md` → "Ciclo 5". Orden de ejecución pedido:
> RF-115 → RF-123 → RF-116 → RF-120 → RF-122 → RF-117/118 → RF-119/121 → RF-126 → RF-132 →
> RF-114/124/125 → RF-127…RF-130 → RF-131.

| # | ID | Título | Prioridad | Depende de | Estado |
|---|---|---|---|---|---|
| 1 | RF-115 | Fechas oficiales (15-ene 00:00 → 16-feb 00:00 exclusivo, 32 días) | Alta | — | COMPLETADO (Vercel: configuración manual pendiente) |
| 2 | RF-123 | Partidas durante suspensiones (filtro centralizado) | Alta | — | COMPLETADO (sin migración) |
| 3 | RF-116 | Especialista: mínimo 50 partidas con el campeón | Alta | RF-123 | COMPLETADO |
| 4 | RF-120 | Desempate del Campeón general + resolución administrativa | Alta | — | COMPLETADO |
| 5 | RF-122 | El Constante y Perseverancia (exclusiones, desempates, sorteo sobre candidatos definitivos) | Alta | RF-118 | COMPLETADO |
| 6 | RF-117 | Asignación centralizada de premios | Alta | RF-116, RF-120 | COMPLETADO |
| 7 | RF-118 | Orden de asignación y exclusiones | Alta | RF-117 | COMPLETADO |
| 8 | RF-119 | Redistribución de categorías sin ganador | Alta | RF-117 | COMPLETADO |
| 9 | RF-121 | Premios compartidos | Alta | RF-119 | COMPLETADO |
| 10 | RF-126 | Escenarios simulados | Media-Alta | RF-116…RF-123 | COMPLETADO |
| 11 | RF-132 | Modo Cine en el módulo de Twitch | Media | — | COMPLETADO |
| 12 | RF-114 | Reglamento definitivo | Alta | RF-115…RF-123 | COMPLETADO |
| 13 | RF-124 | Inscripción, pagos y devoluciones | Alta | — | COMPLETADO |
| 14 | RF-125 | Retirar avisos de "pendiente" ya resueltos | Media-Alta | RF-114 | COMPLETADO |
| 15 | RF-127 | Términos y condiciones (6 secciones) | Media | — | COMPLETADO |
| 16 | RF-128 | Política de privacidad breve | Media-Alta | — | COMPLETADO |
| 17 | RF-129 | Estrategia futura de retención histórica (solo documentación) | Media | — | COMPLETADO |
| 18 | RF-130 | Consolidar pendientes legales y situación de Riot | Media | — | COMPLETADO |
| 19 | RF-131 | Validación final | Alta | todos | COMPLETADO |
# RF-101 — Despliegue temporal en modo DEMO

> 2026-12-07, rama `feature/automated-development-workflow`. Guía: `docs/MODO_DEMO.md`. Detalle: `docs/INFORME_EJECUCION.md` (sección "RF-101").

| # | ID | Título | Prioridad | Depende de | Estado |
|---|---|---|---|---|---|
| 1 | RF-101 | Modo DEMO desplegable en Vercel (datos ficticios, solo lectura, Flyypy con Twitch real) | Alta | Simulación, tercer ciclo | COMPLETADO (despliegue pendiente: lo realiza el usuario) |
