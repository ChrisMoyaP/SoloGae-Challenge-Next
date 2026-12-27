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
- ~~**Pagos confirmados**~~ (resuelto en el ciclo 7, RF-C7-05): pozo = participantes confirmados × $15.000, congelado al inicio.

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

---

# Ciclo 6 — Reglamento, premios y cierre del torneo (RF-C6-01 … RF-C6-16)

> 2026-12-19, rama `feature/ciclo-6-reglamento-premios` (desde `desarrollo` `9454f23`, que ya integra los ciclos 4 y 5 y la DEMO).
> Plan y decisiones pendientes: `docs/CYCLE_6_PLAN.md`. Informe: `docs/CYCLE_6_REPORT.md`. Guía manual: `docs/CYCLE_6_VALIDACION_MANUAL.md`.
> **Reemplaza** la sección "Distribución oficial confirmada (SoloGae 2)" y los criterios de Perseverancia, Especialista (mínimo 50) y Mejor KDA (> 100) de los ciclos 2 y 5.

| # | ID | Título | Reemplaza | Estado |
|---|---|---|---|---|
| 1 | RF-C6-01 | Eliminar Perseverancia | RF-70, RF-95, RF-96 | COMPLETADO |
| 2 | RF-C6-02 | Top 2 ($30.000) | — | COMPLETADO (D5 aprobada: desempates del campeón; si no es elegible, sube el siguiente) |
| 3 | RF-C6-03 | Especialista sin mínimo de partidas | RF-116 | COMPLETADO |
| 4 | RF-C6-04 | Mejor KDA: al menos 100 partidas | RF-13/RF-67 (> 100) | COMPLETADO |
| 5 | RF-C6-05 | El Constante: único ganador, excluye Top 1 y Top 2 | RF-72/RF-122 | COMPLETADO (D7 aprobada: excluye solo Top 1 y Top 2; ganadores de Racha/OTP/KDA sí pueden ganarlo) |
| 6 | RF-C6-06 | Acumulación de premios | RF-118 | COMPLETADO |
| 7 | RF-C6-07 | Redistribución monetaria del pozo | RF-15 | COMPLETADO (D3: pozo insuficiente por prioridad 50 % → Top 2 → El Constante → tercios; D8: el campeón no recibe redistribución) |
| 8 | RF-C6-08 | Criterios de desempate | — | COMPLETADO (D4, D5, D6 y D8 aprobadas: se mantienen los desempates vigentes) |
| 9 | RF-C6-09 | Interfaz de desafíos (`/stats`) | RF-19 | COMPLETADO |
| 10 | RF-C6-10 | Pozo en Inicio | RF-15 | COMPLETADO (sin cambios de código: usa el cálculo central) |
| 11 | RF-C6-11 | Requisitos de participación (reglamento) | RF-114 | COMPLETADO |
| 12 | RF-C6-12 | Prohibición de DuoQ (reglamento) | — | COMPLETADO (alertas y herramientas: ciclo 7) |
| 13 | RF-C6-13 | Cuenta única e invitados (reglamento) | — | COMPLETADO (cuenta única. **Sin invitados gratuitos**: todo participante confirmado aporta al pozo; reemplaza D9) |
| 14 | RF-C6-14 | Congelamiento del ranking final | — | COMPLETADO EN CÓDIGO (D1-B / D2-A: captura en dos lecturas, revisión administrativa, aprobación protegida). Migración preparada, **no aplicada**; pruebas @db PENDIENTES (D11) |
| 15 | RF-C6-15 | Cálculo definitivo persistente de ganadores | — | COMPLETADO EN CÓDIGO (resultados persistidos en `tournament_results` al aprobar; migración no aplicada) |
| 16 | RF-C6-16 | Simulación y pruebas | RF-126 | COMPLETADO (incluye flujo de cierre en simulación, escenario «Cierre pendiente» y panel) |

## Distribución vigente (ciclo 6)

| Categoría | Premio |
|---|---|
| Campeón general (Top 1) | 50 % del pozo |
| Top 2 | $30.000 |
| El Constante | $15.000 |
| Mejor Racha | 1/3 del saldo |
| Especialista (OTP) | 1/3 del saldo |
| Mejor KDA | 1/3 del saldo |

Saldo = pozo − 50 % − $30.000 − $15.000. Pozo = participantes confirmados × $15.000 (todos aportan; congelado al inicio del torneo, implementación en el ciclo 7). Con 20 participantes: 150.000 / 30.000 / 15.000 / 35.000 × 3.

**Pozo insuficiente (D3, menos de 6 participantes):** el campeón conserva el 50 % y el saldo cubre en orden Top 2 (hasta $30.000), El Constante (hasta $15.000) y el resto en tercios. Con 5 participantes: 37.500 / 30.000 / 7.500 / 0 × 3. El sitio marca los premios reducidos o de $0.

**Sin ganador (D8):** el monto pasa a Racha, Especialista y KDA con ganador; si ninguna tiene, queda pendiente de la organización (el campeón nunca recibe más del 50 %). Se distingue asignado y pendiente.

## Revisión del reglamento contra el PDF oficial (2026-12-19)

- Referencia: `Reglamento_SoloGae_2_Premios_Actualizados.pdf` (10-dic-2026), publicado para descarga en `/documentos/reglamento-sologae-2.pdf`.
- RF-C6-11 corregido: la cuenta nueva es **recomendada, no obligatoria**; se admite cuenta secundaria o existente de Platino 1 o inferior al inscribirse, salvo aprobación expresa. Se eliminó "cuenta nueva o sin clasificar durante una temporada completa".
- Estructura de 14 secciones como el PDF, con reglas recuperadas (DuoQ detallado, consultas con evidencia, aceptación y situaciones excepcionales, ejemplo de 20 pagos).
- Prevalecen sobre el PDF las decisiones del ciclo 6 (OTP sin mínimo, KDA 100, El Constante D7, campeón 50 % D8, pozo insuficiente D3, invitados D9, cierre D1/D2). La página lo indica junto a la descarga.
- Observaciones resueltas por la organización: la cuenta principal solo puede ser la de competición con aprobación expresa; una suspensión, por sí sola, no quita el derecho a premios (rango y LP según Riot; las partidas jugadas durante la suspensión no cuentan).
- PDF descargable **regenerado** con las mismas reglas de la web (7 páginas, formato del original). Fuente: `scripts/docs/reglamento-pdf.html`; se genera con `node scripts/docs/build-reglamento-pdf.mjs`. La prueba `req-c6-reglamento-pdf.spec.ts` verifica que cada regla del PDF figure en la web.
- Cierre del ciclo 6 (decisión de la organización): se eliminan los invitados gratuitos del reglamento web, del PDF y del tooltip del pozo. Todo participante confirmado aporta $15.000; no se identifica quién paga.
- Estado: **PENDIENTE DE VALIDACIÓN MANUAL FINAL** de la organización. El ciclo 7 no inicia hasta su autorización expresa.

## Planificación de ciclos (6 a 10)

Detalle completo, dependencias, criterios y trazabilidad de la renumeración: `docs/PLANIFICACION_CICLOS.md`
(reemplaza a `docs/PLANIFICACION_CICLOS_7_9.md`).

| Ciclo | Objetivo | Depende de | Requerimientos | Estado |
|---|---|---|---|---|
| 6 | Reglamento, premios y cierre del torneo | — | RF-C6-01…16 | COMPLETADO (pendiente `test:db` y Riot real) |
| 7 | Automatización y estabilidad operativa | 6 | RF-C7-01…11 | **APROBADO** por la organización (20-dic); pendientes de configuración y validación productiva → Ciclo 9 (ver `docs/CYCLE_7_REPORT.md`) |
| 8 | Streaming multiplataforma y Multistream | 6 | RF-C8-01…03, RF-MS-01…16 | APROBADO 20-dic-2026 (`docs/CYCLE_8_REPORT.md`; integración real en el ciclo 9) |
| 9 | Integración y salida a producción | 6, 7 (y 8) | RF-C9-01…07 | PENDIENTE |
| 10 | Panel administrativo | 6, 7 | RF-C10-01…09 | PENDIENTE |

### Ciclo 7 — Automatización y estabilidad operativa · APROBADO (20-dic-2026)

Aprobado por la organización: validó manualmente el congelamiento del pozo; el lease, la recuperación y la línea base se dan por validados con las pruebas automatizadas. Los pendientes de configuración y validación productiva pasan al Ciclo 9.

| # | ID | Requerimiento | Estado |
|---|---|---|---|
| 1 | RF-C7-01 | Worker `sologae-scheduler` (Cloudflare, plan gratuito; crons desactivados) | COMPLETADO |
| 2 | RF-C7-02 | `POST /api/jobs/ingest` (reutiliza `runIngestion`; `SCHEDULER_SECRET`) | COMPLETADO |
| 3 | RF-C7-03 | `POST /api/jobs/snapshot` y capturas por franja de 30 min (`rank_snapshot_captures`) | COMPLETADO |
| 4 | RF-C7-04 | Línea base del torneo (`tournament_baselines`, aprobación con bloqueo) | COMPLETADO |
| 5 | RF-C7-05 | Pozo congelado (antiguo RF-C7-11; elimina `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS`) | COMPLETADO |
| 6 | RF-C7-06 | Cliente de Riot configurable (ventanas, 429, 5xx/timeout, 401/403) | COMPLETADO |
| 7 | RF-C7-07 | Columnas aditivas en `participant_sync_status` | COMPLETADO |
| 8 | RF-C7-08 | Registro de ejecuciones, lease, `GET /api/jobs/status` y alertas por Resend | COMPLETADO |
| 9 | RF-C7-09 | Procedimientos administrativos por script (`docs/PROCEDIMIENTOS_ADMIN.md`) | COMPLETADO |
| 10 | RF-C7-10 | Migraciones `2027-01-c7-*.sql`, `/api/setup` y pruebas `@db` | COMPLETADO (`test:db` 21/21 en el proyecto aislado `sologae-testing`; producción sin migrar) |
| 11 | RF-C7-11 | Revisión de contacto/Resend y checklist de configuración | COMPLETADO |

Acciones manuales de la organización (ciclo 7): aplicar las migraciones en producción (ya validadas en `sologae-testing`), conseguir una clave de Riot que no expire cada 24 h,
configurar `SCHEDULER_SECRET` en Vercel y Cloudflare, `ALERT_EMAIL_TO`/Resend, desplegar el Worker,
activar los crons antes del 15-ene-2027 y retirar el cron de Vercel. Checklist: `docs/CLOUDFLARE_SCHEDULER.md` §10.

### Ciclo 8 — Streaming multiplataforma y Multistream · APROBADO (20-dic-2026)

Informe: `docs/CYCLE_8_REPORT.md`.

| # | ID | Requerimiento | Estado |
|---|---|---|---|
| 1 | RF-C8-01 | Importación de participantes mediante CSV, con el enlace de streaming (antiguo RF-C7-03) | COMPLETADO (columna única `stream`; acepta los encabezados antiguos de Twitch) |
| 2 | RF-C8-02 | Modelo de datos de streaming (`stream_url`, compatible con `twitch_username`) (antiguo RF-C7-12) | COMPLETADO (migración `2027-02-c8-stream-url.sql` validada en `sologae-testing`; producción pendiente; `twitch_username` se elimina en el ciclo 9) |
| 3 | RF-C8-03 | Detección de plataforma, validación y normalización del enlace (antiguo RF-C7-13) | COMPLETADO |
| 4 | RF-MS-01 | Página `/multistream` desde el botón Modo Cine (sin reactivar `/live`) | COMPLETADO |
| 5 | RF-MS-02 | Stream principal conservado desde Inicio y modificable | COMPLETADO |
| 6 | RF-MS-03 | Modo cuadrícula | COMPLETADO |
| 7 | RF-MS-04 | Modo lateral | COMPLETADO |
| 8 | RF-MS-05 | Modo inferior | COMPLETADO |
| 9 | RF-MS-06 | Una única transmisión a pantalla completa en cualquier modo | COMPLETADO |
| 10 | RF-MS-07 | Selector unificado de transmisiones (`Directos 3/5`) | COMPLETADO |
| 11 | RF-MS-08 | Carga selectiva de reproductores | COMPLETADO |
| 12 | RF-MS-09 | Integración oficial con Twitch, Kick y YouTube | COMPLETADO en código y simulación (APIs reales de Kick y YouTube sin probar: faltan credenciales) |
| 13 | RF-MS-10 | Audio | COMPLETADO (YouTube y Twitch con sus API oficiales; Kick con control nativo) |
| 14 | RF-MS-11 | Estados sin transmisiones (`SleepingTv`) | COMPLETADO |
| 15 | RF-MS-12 | Actualización dinámica | COMPLETADO |
| 16 | RF-MS-13 | Navegación y controles | COMPLETADO |
| 17 | RF-MS-14 | Compatibilidad (escritorio, móvil, simulación, DEMO, producción) | COMPLETADO (producción: ciclo 9) |
| 18 | RF-MS-15 | Rendimiento | COMPLETADO (máx. 4 al entrar y 9 simultáneos) |
| 19 | RF-MS-16 | Validaciones | COMPLETADO |

### Ciclo 9 — Integración y salida a producción

| # | ID | Requerimiento | Estado |
|---|---|---|---|
Guía consolidada: `docs/SALIDA_PRODUCCION.md`. Trabajo en `feature/speedrun` (instrucción de la organización), sin commits.

| # | ID | Requerimiento | Estado |
|---|---|---|---|
| 1 | RF-C9-01 | Integración de ramas | BLOQUEADO (organización): `origin/desarrollo` está en `9454f23`, sin los ciclos 6–8; la organización integra `feature/speedrun` |
| 2 | RF-C9-02 | Migraciones en producción (con respaldo y autorización) | PREPARADO: secuencia, respaldo y recuperación en la guía §4; las aplica la organización |
| 2b | RF-C9-02b | Traspaso `twitch_username` → `stream_url` y RETIRADO → `withdrawn` | COMPLETADO: el código ya no depende de la columna; los scripts de datos separados (`scripts/sql/data/`) se ensayaron en `sologae-testing` |
| 3 | RF-C9-03 | Validación de base de datos (`pnpm test:db`) | COMPLETADO: 6 archivos, 27 pruebas; sin restos |
| 4 | RF-C9-04 | Validación con Riot real | COMPLETADO, solo lectura (`scripts/riot/validate-riot.mjs`, 15 servidores). La clave de **producción** está pendiente (bloqueante) |
| 4b | RF-C9-04b | Streaming real: Twitch validado; mínimo 400×300; caché de YouTube según la cantidad de canales | COMPLETADO para Twitch. Kick y YouTube: PENDIENTE (sin credenciales; pasos en la guía §5) |
| 5 | RF-C9-05 | Configuración de producción (variables, Worker, Vercel) | PREPARADO: inventario y comandos en la guía §3 y §7; los aplica la organización |
| 6 | RF-C9-06 | Ensayo general (regresión única) | Ver resultados abajo |
| 7 | RF-C9-07 | Publicación (activar crons del Worker, retirar el cron de Vercel) | PENDIENTE (organización, guía §7.2–7.3) |

**Regresión del ciclo 9 (20-dic-2026):**

| Comando | Resultado |
|---|---|
| typecheck · lint · lint:e2e | OK, sin advertencias |
| Vitest | 108 archivos, 742 pruebas |
| Worker (`workers/sologae-scheduler`) | 8 pruebas + typecheck |
| `test:db` (`sologae-testing`, destino verificado) + restos | 27 pruebas; 0 restos |
| `build:isolated` + `mock:check-bundle` | OK (99 archivos públicos sin rastros de la simulación) |
| E2E completa (escritorio + móvil) | 203 pasaron, 13 omitidas por diseño (pruebas solo de escritorio o solo de móvil), 0 fallaron |
| DEMO (`demo:build` + `test:e2e:demo`) | 6 pasaron |
| Simulación (`test:e2e:mock`) | Primera ejecución: 57 pasaron, 7 omitidas por diseño y 2 fallaron (`req-c6-cierre`, en escritorio y móvil: seguía buscando el pozo en `/stats`, que desde el ciclo 8 está en `/premios`). Se corrigió la ruta y se repitió solo esa prueba: 4 pasaron. |

Pruebas actualizadas por reglas reemplazadas (justificadas):
- `import/route.test.ts`: el INSERT ya no incluye `twitch_username`.
- `tests/e2e-mock/req-c6-cierre.spec.ts`: la asignación del pozo se busca en `/premios` (cambio de navegación del ciclo 8).
- `multistreamLayout.test.ts` y `req-c8-multistream.spec.ts`: el mínimo de 534 px en escritorio y una sola columna en móvil sustituyen el mínimo de 400 px y las 2 columnas móviles.

**Ciclo 9 · continuación (20-dic-2026): datos reales y optimización de Riot.** Detalle en `docs/SALIDA_PRODUCCION.md` §12.

| # | ID | Requerimiento | Estado |
|---|---|---|---|
| 8 | RF-C9-08 | Clave personal de Riot (app 920493) | Se usa `RIOT_API_KEY`. La API no distingue una clave personal de una de desarrollo: la organización debe confirmarlo en el portal. La clave de producción para una publicación abierta queda pendiente |
| 9 | RF-C9-09 | Revisión local con datos reales (rama Neon `revision-real`, 3 cuentas) | COMPLETADO (`scripts/review-local.mjs`, puerto 3121) |
| 10 | RF-C9-10 | Páginas públicas sin consultas a Riot (rango y "en partida" desde Neon) | COMPLETADO (migración 11 `2027-02-c9-participant-live.sql`) |
| 11 | RF-C9-11 | Limitador 15/1 s y 80/120 s por región, con presupuesto compartido en Neon | COMPLETADO |
| 12 | RF-C9-12 | Detección por spectator, listado incremental y rango tras cada partida; el snapshot reutiliza el rango | COMPLETADO |
| 13 | RF-C9-13 | Worker adaptativo (2 min en la ventana rápida, 15 min fuera de ella) | IMPLEMENTADO, **no activado**: recomendación en la guía §12.6 |
| 14 | RF-C9-14 | Reserva atómica del presupuesto de Riot en Neon antes de cada solicitud (migración 12 `2027-02-c9-riot-budget.sql`). La captura reutilizada conserva la fecha real del dato. `review-local auto` | COMPLETADO |
| 15 | RF-C9-15 | Preproducción autónoma: sologae-preprod (rama desarrollo, All Deployments, bypass, crons de Vercel desactivados), rol `sologae_app` en revision-real, Worker adaptativo (corrección de la ingesta de reposo y cabecera de bypass) y `review-local status` | COMPLETADO (20-dic-2026): `1d8fd69` desplegado en https://sologae-preprod.vercel.app (protegido); Worker versión `66416717` con cron `*/2`, primeras ejecuciones desde Cloudflare 17:00; ingesta local detenida |
| 16 | OBS-01..04 | Revisión con datos reales: columna «Directos» multiplataforma; estado «En directo» del Ranking desde la consulta compartida `/api/twitch/live` (antes `online` fijo en `false`); cuadrícula de Multistream que prioriza el ancho (2 lado a lado, 2+1, 2×2); enlace compartible de Vercel para el grupo de prueba | COMPLETADO: `26acc73` desplegado; validado con datos reales (Flyypy y Diego «En directo» en Ranking, Inicio, Perfil y Multistream; 2 reproductores lado a lado en escritorio y apilados en móvil; enlace compartido sin sesión) |

Cuentas reales (rama `revision-real`): Diego#LASa, Meeex#LAS y Flyypy#6969, las tres de LAS. Se recuperaron 41 partidas (20 + 1 + 20) con 49 solicitudes. La segunda ingesta hizo 3 solicitudes y no repitió descargas. Una partida real nueva (Diego y Meeex juntos) se detectó y se guardó en la ejecución siguiente, con el LP actualizado.

Validación (solo lo afectado):
- typecheck y lint OK;
- Vitest de `src/lib`, `src/mock`, `src/services` y `app/api`: 75 archivos, 546 pruebas;
- Worker: 12 pruebas;
- `test:db`: 27 pruebas, 0 restos;
- DEMO E2E: 6.

Pruebas actualizadas por reglas reemplazadas:
- RF-77: las rutas públicas ya no hacen ninguna llamada a spectator (antes, una por participante);
- `/api/riot`: ya no exige `RIOT_API_KEY`;
- valores por defecto del limitador;
- 16 tablas en la prueba de consistencia del esquema.

### Ciclo 10 — Panel administrativo

| # | ID | Requerimiento | Estado |
|---|---|---|---|
| 1 | RF-C10-01 | Panel administrativo privado (antiguo RF-C7-01) | PENDIENTE |
| 2 | RF-C10-02 | Autenticación y autorización del administrador (antiguo RF-C7-02) | PENDIENTE |
| 3 | RF-C10-03 | Alta y corrección de participantes (antiguo RF-C7-04) | PENDIENTE |
| 4 | RF-C10-04 | Gestión de estados competitivos; reemplaza el marcador `RETIRADO` (antiguo RF-C7-05) | PENDIENTE |
| 5 | RF-C10-05 | Gestión de advertencias (antiguo RF-C7-06) | PENDIENTE |
| 6 | RF-C10-06 | Gestión de suspensiones (antiguo RF-C7-07) | PENDIENTE |
| 7 | RF-C10-07 | Gestión de descalificaciones (antiguo RF-C7-08) | PENDIENTE |
| 8 | RF-C10-08 | Historial de sanciones (antiguo RF-C7-09) | PENDIENTE |
| 9 | RF-C10-09 | Detección y revisión privada de posibles DuoQ (antiguo RF-C7-10) | PENDIENTE |

### Requerimientos eliminados del backlog (decisión de la organización)

Sin gestión de pagos ni invitados: no se agregan tablas ni columnas para:
- registro individual, confirmación, estados, historial o conciliación de pagos;
- panel de pagos;
- invitados;
- `is_guest`.

Se eliminan PAR-07, CFG-07, O9 y el ítem 9 del backlog de la auditoría, así como "Invitados y pagos" de la propuesta anterior del ciclo 7. Detalle: `docs/PLANIFICACION_CICLOS.md` §2.1.

## Pendientes del ciclo 6 (fuera del código)

- Aplicar `scripts/sql/2026-12-c6-tournament-closure.sql` en una rama Neon aislada y ejecutar `pnpm test:db` (D11). Luego, con autorización y respaldo, en producción antes del 16-feb-2027.
- Configurar `ADMIN_CLOSURE_SECRET` en Vercel. Desde el ciclo 7 el pozo se congela al inicio (`scripts/admin/pool.mjs freeze`); `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` se eliminó.
- Validaciones pendientes antes de producción (se mantienen): `pnpm test:db` en una rama aislada y captura real contra Riot (RF-C9-03 y RF-C9-04).
- Confirmar con la organización el uso público de la identidad del streamer en la DEMO (D10).
- Cierre: sigue siendo manual (D2), con `scripts/admin/closure.mjs` (ciclo 7, RF-C7-09).

## Ciclo 10 (cerrado 2026-12-27)

RF-01 a RF-09: COMPLETADO, a la espera de revisión para publicar en preproducción. Detalle: `docs/CYCLE_10_REPORT.md`.

- Pendiente: aclarar la prueba de `app/api/jobs/jobs.test.ts` que ya fallaba antes del ciclo (captura periódica).
