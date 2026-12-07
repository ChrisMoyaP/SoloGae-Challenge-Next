# Reglas de desarrollo — SoloGae

Complementa `CLAUDE.md` y `.claude/agents/sologae-dev.md`. Ante conflicto, prevalece la regla más restrictiva.

## 1. Alcance

- Implementar solo lo que pide el requerimiento y sus criterios de aceptación.
- No modificar comportamiento existente. Si un requerimiento lo exige implícitamente, documentarlo como decisión en el informe; si el impacto es significativo, marcar `BLOQUEADO`.
- No agregar dependencias salvo que sean imprescindibles; si se agregan, con `pnpm add` y justificación en el informe.
- No borrar código, tests ni archivos existentes salvo que el requerimiento lo pida.
- Textos visibles en español. Reutilizar tokens/clases de `app/globals.css` y utilidades de `src/utils`.

## 2. Operaciones prohibidas

| Prohibido | Alternativa |
|---|---|
| commit, push, merge, rebase, cambio de rama, deploy | Dejar los cambios en el working tree y listarlos en el informe |
| Usar `DATABASE_URL` de `.env.local` en pruebas | Mocks (por defecto) o `E2E_DATABASE_URL` exclusiva de pruebas |
| Llamar `/api/setup` (migraciones) o endpoints admin con secretos reales | Tests unitarios con `@/lib/db` mockeado |
| npm / yarn / npx | pnpm / `pnpm exec` / `pnpm dlx` |
| Editar `.claude/settings*.json` o permisos | Documentar en "Intervención manual requerida" |
| Imprimir o versionar credenciales | Valores ficticios (`e2e-mock-*`) |
| Playwright con ventana (`--headed`, `--ui`, `--debug`, `show-report`) | Headless + reporte HTML en `evidencias/` |

## 3. Pruebas

### 3.1 Unitarias (Vitest)
- `*.test.ts(x)` co-ubicados. Route handlers: mockear `@/lib/db` y `fetch` (ver `app/api/prediction/route.test.ts`).
- Todo bug corregido lleva un test que lo reproduce.

### 3.2 E2E (Playwright)
- Configuración: `playwright.config.ts`. Chromium headless, 1 worker, proyectos `desktop` (1440×900) y `mobile` (Pixel 7).
- El servidor (`next dev` en `127.0.0.1:3100`, `E2E_PORT` para cambiarlo) se levanta siempre nuevo (`reuseExistingServer: false`).
- Archivo por requerimiento: `tests/e2e/req-NNN-<slug>.spec.ts`. Título del `describe` con `REQ-NNN`.
- Importar SIEMPRE desde el fixture del proyecto:
  ```ts
  import { test, expect, relevantErrors } from "./fixtures/test"
  ```
  Fixtures disponibles:
  - `mockApi(pathname, body, status?)`: sobrescribe la respuesta de una ruta `/api/*` para ese test.
  - `evidence(nombre)`: captura de página completa en `evidencias/capturas/<REQ>/<proyecto>/<nombre>.png` (también adjunta al reporte).
  - `errorLog`: errores de consola, excepciones, 5xx, rutas /api sin mock y tráfico externo bloqueado. Se adjunta como `registro-errores.json`.
  - `relevantErrors(errorLog)`: lista filtrada; cada test de UI debería terminar con `expect(relevantErrors(errorLog)).toEqual([])`.
- Datos mock: `tests/e2e/fixtures/mock-data.ts` (tipados con `src/types`). Un endpoint nuevo usado por la UI debe agregarse a `DEFAULT_API_MOCKS`; si no, responde 501 y queda en `errorLog.unmockedApiCalls`.
- Cada requerimiento con UI debe generar al menos una captura por proyecto (desktop y mobile).
- Preferir selectores accesibles (`getByRole`, `getByText`, `getByLabel`). No usar `waitForTimeout`.

### 3.3 Aislamiento de datos
- **Por defecto (mocks):** el servidor E2E recibe `DATABASE_URL` hacia un host `.invalid` (nunca resuelve) y claves Riot/Twitch ficticias. Next.js no sobrescribe variables ya definidas, así que `.env.local` queda anulado para esas claves. La prueba `INFRA · aislamiento` lo verifica en cada ejecución.
- **Base exclusiva de pruebas (opcional):** definir `E2E_DATABASE_URL` (p. ej. una rama Neon dedicada) en el entorno del shell, nunca en archivos versionados. `tests/e2e/global-setup.ts` aborta si coincide con `DATABASE_URL` de `.env.local`.
- Pruebas que necesiten base real: título con `@db` y `test.skip(!process.env.E2E_DATABASE_URL, "BLOQUEADO: ...")`. Deben ser de solo lectura y no llamar a `/api/setup`.
- Si no se puede garantizar el aislamiento: no ejecutar esas pruebas, marcar el requerimiento (o la parte) como `BLOQUEADO` y documentarlo.

## 4. Corrección automática

- Ante un fallo: leer el error completo, la captura y `registro-errores.json` en `evidencias/test-results/`, corregir la causa (no el test para que pase) y re-ejecutar.
- Máximo 3 intentos por requerimiento. Después: `FALLIDO`, con el último error en el informe, y continuar con el siguiente independiente.
- Prohibido para "hacer pasar" una validación: `test.skip`/`.only` sin justificación, `@ts-ignore`/`any`, desactivar reglas de lint, bajar umbrales o borrar asserts.

## 5. Criterio de bloqueo

Marcar `BLOQUEADO` (sin pedir confirmación) cuando:
- requiere credenciales, base de datos real o servicios externos no disponibles en modo aislado;
- requiere una operación prohibida (§2);
- los criterios de aceptación son contradictorios o no verificables;
- depende de un requerimiento `BLOQUEADO`/`FALLIDO`.

Siempre: causa, qué se intentó y qué intervención manual lo desbloquearía.

## 6. Definición de terminado

1. Criterios de aceptación cumplidos.
2. `pnpm typecheck`, `pnpm lint`, `pnpm lint:e2e`, `pnpm test` sin errores (y `pnpm build` si aplica).
3. E2E del requerimiento en verde en desktop y mobile, con capturas en `evidencias/capturas/REQ-NNN/`.
4. Sin regresiones en la suite E2E existente.
5. Entrada completa en `docs/INFORME_EJECUCION.md` y estado actualizado en `docs/TAREAS_PENDIENTES.md`.
