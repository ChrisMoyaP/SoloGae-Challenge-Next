# Ciclo 7 — Validación manual

> 2026-12-19. Guía para que la organización valide el ciclo 7 en el **modo simulación** (`pnpm dev:mock`,
> sin red ni base real) y luego en un **Preview** de Vercel con una rama Neon aislada. Ninguna prueba usa
> producción. No ejecutar `pnpm dev:mock` en paralelo con las suites E2E.

## 1. Simulación (`pnpm dev:mock`, panel abajo a la derecha)

| # | Paso | Resultado esperado |
|---|---|---|
| 1.1 | Panel → Escenario "Inicio: línea base" | Reloj simulado 15-ene 00:10; "Pozo sin congelar"; línea base "Sin aprobar" con todos pendientes |
| 1.2 | Trabajos programados → "Ejecutar snapshot" | Snapshot "éxito" (o "incompleta"); "Capturas por franja" > 0; línea base con capturadas y, si corresponde, en revisión |
| 1.3 | "Ejecutar snapshot" otra vez (misma franja) | El total de capturas no cambia (sin duplicados) |
| 1.4 | "Ejecutar ingesta" | Ingesta "éxito" |
| 1.5 | Riot: "Errores 5xx" → "Ejecutar snapshot" | "incompleta (partial)": reintentos agotados en algunos participantes, sin romper la página |
| 1.6 | Riot: "Límite 429" → "Ejecutar ingesta" | Termina (los 429 se reintentan con `Retry-After`) |
| 1.7 | Riot: "Clave expirada 401" → "Ejecutar ingesta" dos veces | "fallida (riot_key_invalid)"; aparece "Alerta activa: riot:key_invalid" (solo registro, sin correo) |
| 1.8 | Riot: "Sin fallas" → "Ejecutar ingesta" | "éxito"; la alerta desaparece (recuperada) |
| 1.9 | "Simular deadline (ejecución parcial)" → "Ejecutar ingesta" | "incompleta (deadline)"; luego "Quitar deadline simulado" |
| 1.10 | "Ejecución simultánea" → "Ejecutar ingesta" | Mensaje "Lease ocupado…" (la ejecución se omite) |
| 1.11 | "Expirar lease (interrupción)" → "Ejecutar ingesta" | "éxito": la ejecución cortada queda como `lease_expired` |
| 1.12 | Administración simulada → elegir un participante en revisión → Línea base → "Resolver participante seleccionado"; repetir con todos los no capturados → "Aprobar línea base" | "Aprobada y bloqueada"; un nuevo snapshot ya no consulta el historial |
| 1.13 | Pozo de premios → "Congelar pozo" | "Pozo congelado: N participantes confirmados"; `/stats` muestra "Pozo congelado" e Inicio "Pozo congelado: $…" |
| 1.14 | Cambiar un participante a "Retirado" | El pozo **no** cambia (congelado). Sin congelar (repetir 1.1), sí baja |
| 1.15 | Escenario "Próximamente" → "Congelar pozo" | Mensaje "El torneo aún no comienza…" |
| 1.16 | `/stats`, Inicio | Ningún texto menciona "pagos confirmados" |

## 2. Preview + rama Neon aislada (organización)

| # | Paso | Resultado esperado |
|---|---|---|
| 2.1 | `pnpm db:verify` y `pnpm db:migrate:testing` | Migraciones del ciclo 7 aplicadas solo en la rama de pruebas |
| 2.2 | `pnpm test:db` | Incluye `@db Ciclo 7 automatización` en verde |
| 2.3 | Preview con `DATABASE_URL` de la rama aislada, `SCHEDULER_SECRET`, `RIOT_API_KEY` dev | Despliegue OK |
| 2.4 | `node scripts/admin/job-status.mjs --target <preview>` | `migrated: true`, sin ejecuciones |
| 2.5 | `node scripts/admin/run-job.mjs snapshot --target <preview> --actor "…" --confirm` | `success`/`incomplete`; `rank_snapshot_captures` con filas de la franja |
| 2.6 | Repetir 2.5 en la misma franja | `captures.duplicates` = participantes |
| 2.7 | Dos `run-job.mjs ingest` simultáneos | Uno `success`, otro 409 `busy` |
| 2.8 | Worker con `TARGET_BASE_URL` = Preview, `wrangler dev --test-scheduled` y `/__scheduled?cron=*/15+*+*+*+*` | Log del Worker `outcome: ok`; ejecución `scheduler` en el estado |
| 2.9 | `pool.mjs status` / `baseline.mjs status` | Pozo calculado; línea base según la fase del Preview |

## 3. Criterios de aceptación

- Ninguna escritura en producción; `vercel.json` sin cambios; crons del Worker desactivados en el repositorio.
- Sin textos de "pagos confirmados"; el pozo congelado no cambia tras retiros.
- Ningún secreto en logs, respuestas ni registros de `.admin-logs/`.
