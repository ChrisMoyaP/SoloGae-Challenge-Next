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
