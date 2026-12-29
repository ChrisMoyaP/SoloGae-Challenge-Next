# SoloGae Challenge — instrucciones para Claude Code

Web en español que sigue un desafío de SoloQ de League of Legends (LAS). Stack: Next.js 15 (App Router) + React 19 + TypeScript estricto + Neon Postgres + TanStack Query + Zustand + Recharts. Rutas en `app/`, lógica en `src/`, alias `@/` → `src/`.

La guía técnica detallada (arquitectura real, seguridad, convenciones, pruebas unitarias) está en
`.claude/agents/sologae-dev.md`. **Léela antes de implementar cualquier requerimiento.**

## Documentos del flujo autónomo

| Archivo | Uso |
|---|---|
| `docs/TAREAS_PENDIENTES.md` | Cola de requerimientos. Fuente única de qué hacer y en qué orden. |
| `docs/REGLAS_DESARROLLO.md` | Reglas obligatorias, criterio de bloqueo, aislamiento de pruebas y validaciones. |
| `docs/INFORME_EJECUCION.md` | Registro por requerimiento + informe final. Se actualiza al cerrar cada requerimiento. |
| `evidencias/` | Capturas y reportes de Playwright (generados, ignorados por git). |

## Flujo de ejecución de requerimientos

Cuando se pida "ejecutar las tareas pendientes" (o equivalente):

1. Lee `docs/TAREAS_PENDIENTES.md` y toma los requerimientos con estado `PENDIENTE`, en orden, respetando `Depende de`.
2. Para cada requerimiento `REQ-NNN`:
   1. Marca `EN CURSO` en la cola.
   2. Implementa el cambio mínimo que cumple los criterios de aceptación.
   3. Agrega pruebas: unitarias (Vitest, co-ubicadas) y E2E en `tests/e2e/req-NNN-<slug>.spec.ts`, con `REQ-NNN` en el título del `describe` para que las capturas vayan a `evidencias/capturas/REQ-NNN/`.
   4. Ejecuta el ciclo de validación (ver abajo). Si algo falla, corrige y repite (máximo **3 intentos de corrección** por requerimiento).
   5. Registra el resultado en `docs/INFORME_EJECUCION.md` (plantilla incluida) y marca el estado final en la cola: `COMPLETADO`, `BLOQUEADO` o `FALLIDO`.
3. Si un requerimiento queda `BLOQUEADO`/`FALLIDO`, documenta la causa y **continúa con los siguientes que no dependan de él**. Los dependientes se marcan `BLOQUEADO (dependencia)`.
4. Al terminar la cola, ejecuta la validación completa (`pnpm validate`) y escribe el **informe final** en `docs/INFORME_EJECUCION.md`.

### Ciclo de validación por requerimiento

```bash
pnpm typecheck          # TypeScript
pnpm lint               # ESLint (app + src)
pnpm lint:e2e           # ESLint (tests/e2e + playwright.config.ts)
pnpm test               # Vitest
pnpm build              # solo si se tocaron rutas, config o dependencias
pnpm exec playwright test tests/e2e/req-NNN-*.spec.ts   # E2E del requerimiento (desktop + mobile)
```
Al cierre de la cola: `pnpm validate` (todo, incluida la suite E2E completa).

## Decisiones autónomas

No pidas confirmación por decisiones menores: nombres, estructura interna, textos de UI coherentes con el sitio, datos mock, selectores de prueba, orden de implementación. Decide, aplica el criterio más conservador y deja constancia en el informe ("Decisiones tomadas").

Detente y marca `BLOQUEADO` (sin preguntar, continuando con lo independiente) solo cuando el requerimiento exija algo prohibido en `docs/REGLAS_DESARROLLO.md` (producción, migraciones, credenciales, nuevas dependencias no justificadas, cambiar funcionalidades existentes) o sea ambiguo en su resultado observable.

## Restricciones absolutas

- Solo **pnpm** (`pnpm add`, `pnpm exec`, `pnpm dlx`). Nunca npm/yarn/npx.
- No hacer commit, push, merge, cambios de rama ni despliegues.
- **Git, despliegues y servicios productivos los gestiona solo la organización** (vigente para todos los ciclos):
  - Prohibido: `commit`, `push`, `pull`, `merge`, `rebase`, `stash`, `reset`, `checkout`/`switch` (de ramas o de
    archivos), `restore`, `clean`, crear o borrar ramas y crear pull requests. No pedir autorización para hacerlos.
  - Permitido: comandos Git de solo lectura (`status`, `diff`, `log`, `branch`, `show`, `reflog`, `fetch`).
  - Si algo depende de Git, informar qué debe hacer la organización manualmente.
  - Rama de trabajo actual: `feature/speedrun` (no cambiarla).
  - Sin despliegues en Cloudflare ni Vercel, sin migraciones en producción y sin cambios en configuraciones de
    servicios productivos (incluido el Worker `sologae-scheduler` y sus Cron Triggers).
- No implementar login, autenticación de usuarios ni panel administrativo hasta el ciclo 10.
- No modificar `.claude/settings*.json` ni permisos de Claude Code.
- No leer en voz alta, imprimir ni copiar valores de `.env.local`; no escribir credenciales en código, tests, logs o docs.
- No usar la base de datos de producción ni llamar a `/api/setup`, `/api/snapshot`, `/api/ingest-matches` contra servidores reales. No ejecutar migraciones.
- No modificar funcionalidades existentes fuera del alcance del requerimiento.
- No abrir ventanas: Playwright siempre headless; no usar `--headed`, `--ui`, `--debug` ni `show-report`. Para ver el reporte, abrir manualmente `evidencias/playwright-report/index.html`.
- No ejecutar `pnpm dev` en paralelo con la suite E2E (comparten `.next/`).
