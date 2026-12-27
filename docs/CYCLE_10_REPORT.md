# Ciclo 10 — Informe (RF-01 a RF-09)

- **Rama:** `feature/speedrun` · **Commit base:** `0b973bb39485355ca5ccdf84cd4beba195518ffd`
- **Cierre:** 2026-12-27. Nueve commits locales de checkpoint, autorizados solo para este ciclo. Sin push ni despliegues.
- **Migraciones:** ninguna. **Consultas nuevas a Riot:** ninguna. **Dependencias nuevas:** ninguna.

| RF | Estado | Checkpoint | Pruebas propias | Observaciones |
|---|---|---|---|---|
| 01 Tendencia LP 24 h | COMPLETADO | `181ec77` | `lpTrend`, `TrendCell`, ruta leaderboard, E2E `req-c10-01` | Compara con la captura más cercana a 24 h atrás |
| 02 Predicción | COMPLETADO | `b6645a5` | `prediction`, panel, ruta, E2E `req-c10-02` | Pesos intermedios propuestos: 40/25/15/10/10 |
| 03 Indicadores en la barra | COMPLETADO | `451e9fa` | componente, E2E `req-c10-03` | Pozo y contador en todas las páginas |
| 04 Quitar tarjetas redundantes | COMPLETADO | `3447fb5` | `page.test`, E2E de Inicio | `Countdown` y su CSS se conservan sin uso |
| 05 Partidas en curso | COMPLETADO | `672c338` | componente (6), E2E `req-c10-05` | Lee la partida ya guardada en Neon |
| 06 Contenedor 96 % / 1900 px | COMPLETADO | `cef214f` | E2E `req-c10-06` (9 páginas, 320–2560 px) | Textos legales limitados a 1100 px |
| 07 Barra en tres grupos | COMPLETADO | `57c2bf8` | E2E `req-c10-07` (320–2560 px) | Hasta 1280 px, el buscador abierto oculta los indicadores |
| 08 Cuadrícula 2 × 2 | COMPLETADO | `b2cee74` | E2E `req-c9-inicio-dashboard` | Una columna hasta 900 px |
| 09 Alineación | COMPLETADO | `cc12161` | E2E `req-c10-09` e historial | Cifras a la derecha bajo su encabezado |

## Decisiones técnicas

- **RF-01:** la tendencia salía «—» porque se comparaba con el registro de hoy, que se sobrescribe cada 30 min. Ahora usa `rank_snapshot_captures` (ventana de 24 h + 6 h, recortada al inicio del torneo) y reemplaza a la consulta anterior.
- **RF-02:** modelo puro en `src/lib/prediction.ts`; solo Neon y solo participantes habilitados. Sin datos suficientes no se muestra porcentaje.
- **RF-05:** no hizo falta migrar: `participant_live_status.game` ya guarda la partida completa. Inicio consulta `/api/riot/live-games` cada 60 s; rotar no genera solicitudes. Un fallo puntual de Data Dragon ya no deja 24 h sin imágenes de campeones.
- **RF-08:** la tarjeta más alta define el alto de las cuatro. Desde 760 px de panel, la lista y la información pasan a la derecha del reproductor. Expandir solo cambia CSS: el iframe no se recrea (comprobado en E2E).
- **RF-09:** `ResultPill` tiene una medida única y se reutiliza en Coincidencias, donde un remake ahora aparece como «Remake».

## Pruebas existentes modificadas (regla reemplazada)

- Fórmula anterior de predicción → RF-02. Tarjetas inferiores de Inicio → RF-03/RF-04.
- Jugadores destacados → RF-05. Proporción 55/45 y Top 8 con directos → RF-08 (2 × 2 y Top 5).

## Validación final

| Comprobación | Resultado |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm lint:e2e` | Sin errores |
| `pnpm test` | 867 de 868. Falla `app/api/jobs/jobs.test.ts` («200: captura la franja…»), que **ya fallaba en el commit base** |
| `pnpm build:isolated` | Correcto |
| E2E completa (escritorio + móvil) | 267 pasadas, 13 omitidas, 0 fallidas |
| E2E modo simulación | 59 pasadas, 7 omitidas, 0 fallidas |

No se ejecutaron: E2E de la DEMO, pruebas contra una base Neon de testing ni reproductores reales (en E2E el reproductor es simulado).

## Riesgos y pendientes

- Prueba de `jobs.test.ts`: espera `success` y recibe `incomplete`. Causa sin confirmar; revisar antes de publicar, porque cubre la captura periódica de rangos.
- La barra superior consulta ranking y desafíos (con caché) también en páginas que antes no lo hacían.
- El carrusel depende de la frecuencia de la ingesta: una partida terminada desaparece con la siguiente actualización, o a los 10 min sin datos.
- El modo simulación no genera partidas en curso: allí se ve el estado vacío.
- A 320 px los nombres largos se abrevian o pasan a dos líneas.

## Reversión

Probada en un clon temporal, con `tsc` sin errores en cada caso. Requiere árbol limpio salvo `.gitignore` y `.graphifyignore`.

| Para revertir | Comando |
|---|---|
| RF-01 | `git revert 181ec77` |
| RF-03 | `git revert 451e9fa` |
| RF-06 | `git revert cef214f` |
| RF-07 (conserva los indicadores) | `git revert 57c2bf8` |
| RF-09 | `git revert cc12161` |
| RF-08 | `git revert cc12161 b2cee74` |
| RF-05 | `git revert cc12161 b2cee74 672c338` |
| RF-04 | `git revert cc12161 b2cee74 672c338 3447fb5` |
| RF-02 | `git revert cc12161 b2cee74 672c338 3447fb5 b6645a5` |

RF-02, RF-04, RF-05 y RF-08 **no se revierten solos sin conflictos**: los RF posteriores editan las mismas líneas de `app/page.tsx` y `app/globals.css`. Los comandos de la tabla arrastran esos RF posteriores; para conservarlos hay que resolver el conflicto a mano. Si se revierte RF-03 y no RF-04, el pozo y el contador no se ven en Inicio.

## Capturas

En `evidencias/capturas/RF-C10-01` … `RF-C10-09` (locales, ignoradas por Git), en `desktop/` y `mobile/`.
