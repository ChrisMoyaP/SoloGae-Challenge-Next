# Ciclo 6 — Reglamento, premios y cierre del torneo (plan)

> Rama: `feature/ciclo-6-reglamento-premios`, creada el 2026-12-19 desde `desarrollo` actualizado (`9454f23`).
> Referencias: `docs/SOLOGAE_CURRENT_STATUS.md` (auditoría), `docs/TAREAS_PENDIENTES.md`, `docs/DECISIONES_PENDIENTES_ORGANIZACION.md`.
> Agente y metodología: `.claude/agents/sologae-dev.md`, `docs/REGLAS_DESARROLLO.md`.

## 1. Estado del repositorio al iniciar

| Verificación | Resultado |
|---|---|
| Árbol de trabajo | Limpio (rama previa `feature/speedrun`, idéntica a `origin/desarrollo`) |
| `git fetch --all --prune` | OK; 3 ramas remotas eliminadas (ya fusionadas) |
| `feature/legal-y-contacto` (ciclos 4 y 5) | **Ya integrada** en `origin/desarrollo` (PR #15). No hace falta PR |
| `feature/sologae-demo` | **También fusionada** en `desarrollo` (`9454f23`), y `desarrollo` volvió a la DEMO (PR #16). El código `DEMO_MODE` ya vive en `desarrollo` |
| `desarrollo` local | 15 commits atrás → actualizado con `git pull --ff-only` |
| `main` | `cfb2caf`, sin cambios (no se toca) |
| Nueva rama | `feature/ciclo-6-reglamento-premios` desde `desarrollo` (`9454f23`) |

## 2. Relación con requerimientos existentes

| Ciclo 6 | Reemplaza o modifica | Archivos principales |
|---|---|---|
| RF-C6-01 Eliminar Perseverancia | RF-70, RF-95, RF-96, parte de RF-118/RF-122 | `src/constants/prizes.ts`, `src/lib/challenges.ts`, `src/lib/prizeAllocation.ts`, `src/components/Challenges`, `app/reglamento/page.tsx`, `mocks/` |
| RF-C6-02 Top 2 | Nuevo (usa RF-120 para desempates) | `prizes.ts`, `prizeAllocation.ts`, `Challenges`, `app/api/challenges/route.ts`, `scripts/admin/draw-record.mjs` |
| RF-C6-03 Especialista sin mínimo | RF-66, RF-116 | `challenges.ts`, `types/Challenges.ts`, `Challenges` |
| RF-C6-04 KDA ≥ 100 | RF-13, RF-67 | `challenges.ts`, `prizes.ts`, reglamento |
| RF-C6-05 El Constante | RF-72, RF-122 | `prizeAllocation.ts`, `prizes.ts` |
| RF-C6-06 Acumulación | RF-118 | `prizeAllocation.ts`, `PRIZE_ACCUMULATION_RULES` |
| RF-C6-07 Pozo | RF-15, RF-119 | `src/utils/prizePool.ts` |
| RF-C6-08 Desempates | RF-69, RF-120, RF-121 | sin cambios hasta confirmar |
| RF-C6-09 / 10 Interfaz | RF-19, RF-93, RF-112 | `Challenges`, `app/page.tsx` (sin cambios: usa el cálculo central) |
| RF-C6-11 / 12 / 13 Reglamento | RF-103, RF-114 | `app/reglamento/page.tsx` |
| RF-C6-14 / 15 Cierre y ganadores | Nuevo | propuesta en §5 (no implementado) |
| RF-C6-16 Simulación y pruebas | RF-126, RF-55 | `mocks/`, pruebas unitarias y E2E |

## 3. Fase A — reglas claras (implementada en este ciclo)

- **RF-C6-01:** se elimina Perseverancia de categorías, asignación, `/stats`, perfil, reglamento, resoluciones administrativas y simulación. Se conservan las estadísticas de actividad (`lastWeekWindow`, `gamesInLastWeek`, días con partidas).
- **RF-C6-02:** categoría `runner_up` ("Top 2", $30.000 fijos): el mejor elegible del ranking general después del campeón, con los mismos desempates del campeón. Puede ganar Racha, OTP y KDA; no El Constante. Un empate persistente se resuelve con un registro administrativo (`prize_draws`, categoría `runner_up`, sin migración).
- **RF-C6-03:** Especialista sin mínimo de 50 ni campeón declarado; cuenta el campeón con más victorias (requiere al menos una victoria). Se eliminan `specialistPending` y `specialistMinGames`.
- **RF-C6-04:** `KDA_MIN_VALID_GAMES` = 100; la fórmula no cambia.
- **RF-C6-05 / 06:** El Constante con un único ganador; excluye al Top 1, al Top 2 y (sin cambios, D7) a los ganadores de Racha, OTP y KDA. Cada regla de acumulación es una exclusión explícita, así que el resultado no depende del orden de entrada.
- **RF-C6-07:** 50 % / $30.000 / $15.000 / tercios del saldo, en pesos enteros. Con la cuota de $15.000, cada tercio es 2.500·n − 15.000 (siempre entero). Con menos de 6 pagos la distribución se marca inválida y no se muestran montos (sin premios negativos) hasta que la organización defina el mecanismo (D3).
- **RF-C6-09 / 10:** `/stats` muestra las seis categorías vigentes (con la tarjeta del Top 2) y el tooltip del pozo actualizado. Inicio ya usaba el cálculo central y refleja el pozo nuevo sin cambios de código.
- **RF-C6-11 / 12 / 13:** reglamento con requisitos de cuenta, revisión manual, cuenta fija durante el torneo, (invitados sin pago: retirado al cierre del ciclo), DuoQ prohibido con suspensión de un día sin descuento de LP.
- **RF-C6-16:** mocks y pruebas actualizados (ver informe).

## 4. Fase B — decisiones de la organización (implementada tras las respuestas D1–D12)

Pendiente de las respuestas a D1–D12 (§6): RF-C6-08 (desempates nuevos), RF-C6-14 (congelamiento), RF-C6-15 (cálculo definitivo persistente) y el mecanismo para un pozo insuficiente.

## 5. Propuesta técnica — RF-C6-14 / RF-C6-15 (aprobada como alternativa B; ver §6 y el informe)

### 5.1 Problema

`/api/leaderboard` consulta el rango en vivo a Riot (league-v4). Después del 16-feb-2027 00:00 (America/Santiago), una partida nueva cambia los LP y, con ello, Campeón y Top 2. Riot **no entrega el rango histórico** de un jugador en una hora dada: solo el rango actual y las partidas (match-v5), que no incluyen el LP ganado o perdido.

### 5.2 Partidas que comienzan antes del cierre y terminan después

Las estadísticas por partida ya se calculan por hora de **inicio** (`gameStartTimestamp < fin`), así que esa partida cuenta para Racha, OTP, KDA y El Constante. El problema es solo el **rango final**. Opciones:

- **A. Foto estricta a las 00:00:** capturar league-v4 lo más cerca posible del cierre. Las partidas en curso no suman LP aunque cuenten en las estadísticas. Es simple, pero incoherente con las estadísticas, y la captura nunca es instantánea.
- **B. (Recomendada) Captura por participante al terminar su última partida válida:**
  1. Al cierre, se consulta spectator-v5 por participante. Si no está en partida, se captura league-v4 de inmediato.
  2. Si está en una partida iniciada antes del cierre, queda `pending` y se reintenta hasta que termine (con un tope, p. ej. 2 h).
  3. Antes de aceptar cada captura, se consulta match-v5 (`startTime >= fin`). Si ya empezó otra partida después del cierre, el LP leído no es atribuible: se usa la última foto previa (`rank_snapshots` del día o una foto tomada al cierre) y la fila queda `needs_review` para revisión manual.

### 5.3 Esquema propuesto (script SQL, no ejecutado)

- `tournament_closures(event_key PK, status, policy, started_at, captured_at, computed_at, approved_at, approved_by, notes)`, con `status` ∈ `capturing | captured | computed | approved`.
- `tournament_final_standings(event_key, participant_id, game_name, tag_line, alias, region, tier, rank, lp, rank_value, games, wins, source, captured_at, last_match_id, needs_review, UNIQUE(event_key, participant_id))`, con `source` ∈ `league_v4 | snapshot_fallback | manual`.
- `tournament_results(event_key, status, payload JSONB, input_hash, computed_at, approved_at, UNIQUE(event_key))`, con `status` ∈ `draft | approved`.

Todo es idempotente (`CREATE TABLE IF NOT EXISTS`, `ON CONFLICT`) y no destructivo. Se ejecuta primero en una rama Neon aislada (D11).

### 5.4 Proceso administrativo (Bearer secreto, fallo cerrado, rate limit admin)

1. `POST /api/admin/tournament/close`: solo si la fase es `closed`. Captura o reintenta las filas pendientes o fallidas, sin reescribir las ya capturadas. Se puede repetir sin efectos duplicados y recupera fallos parciales de Riot.
2. `POST /api/admin/tournament/compute`: ejecuta `allocatePrizes` y `computeFinalAmounts` en el servidor con las filas congeladas, las estadísticas (partidas con inicio antes del cierre), la elegibilidad, las resoluciones y los pagos confirmados. Guarda `draft` con un `input_hash` para que sea reproducible.
3. `POST /api/admin/tournament/approve`: fija `approved`. Después, ningún endpoint recalcula. Reabrir exige un procedimiento manual documentado.
4. `/api/leaderboard` y `/stats`: si la fase está cerrada y hay standings capturados, leen lo congelado en lugar de Riot; si no, muestran "Resultados provisionales: cierre en proceso".

## 6. Decisiones de la organización (respondidas el 2026-12-19)

| ID | Decisión aprobada | Implementación |
|---|---|---|
| D1 | **B.** Rango definitivo tras la última partida iniciada dentro del periodo; prohibido iniciar partidas clasificatorias tras el cierre hasta confirmar la captura; sin evidencia → revisión administrativa (no se reconstruye LP); tras aprobar, nada cambia | `src/lib/closure/capture.ts` (dos lecturas idénticas, espera de 10 min tras la última partida, partidas posteriores → revisión), reglamento §4 «Cierre del torneo» |
| D2 | **A.** Procedimiento manual, protegido, idempotente y recuperable; automatización en el ciclo 8 | `app/api/admin/closure` (`ADMIN_CLOSURE_SECRET`), cortes por tiempo reanudables, aprobación repetible |
| D3 | **B.** 50 % fijo; saldo en orden Top 2 → El Constante → tercios; sin negativos; marcar reducido/$0; en el reglamento | `computePrizeDistribution`, marcas en `/stats`, reglamento §5 «Pozo insuficiente» |
| D4 | **A.** Racha: mejor → segunda → KDA de la mejor racha → compartido | Sin cambios |
| D5 | **A.** Top 2 con los desempates del campeón; no elegible → siguiente | Sin cambios (ya aplicado) + texto en el reglamento |
| D6 | **A.** Desempates vigentes de Especialista y KDA | Sin cambios |
| D7 | **B.** El Constante excluye solo Top 1 y Top 2; ganadores individuales pueden ganarlo; 3 partidas/día y sorteo | `downstream` en `prizeAllocation.ts`, textos de premios y reglamento |
| D8 | Redistribución entre porcentuales con ganador; el campeón conserva el 50 %; sin receptores → pendiente; distinguir asignado/pendiente | `computeFinalAmounts` (`status`, `assigned`, `pending`), `/stats` |
| D9 | ~~**A.** Invitados compiten y ganan cualquier premio~~ → **Reemplazada (19-dic):** no hay invitados gratuitos; todo participante confirmado aporta $15.000 al pozo; sin gestión de pagos | Textos de invitados retirados del reglamento, el PDF y el tooltip |
| D10 | DEMO sin cambios adicionales; sin despliegue | Repositorio nulo en DEMO (sin cierre) |
| D11 | Migraciones preparadas, no ejecutadas; pruebas @db pendientes si no hay ambiente | `scripts/sql/2026-12-c6-tournament-closure.sql`, `tests/db/closure.db.test.ts` |
| D12 | `TAREAS_PENDIENTES.md` como seguimiento; versionar al aprobar; no tocar `feature/speedrun` | Aplicado |

## 7. Validación prevista

`pnpm typecheck`, `pnpm lint`, `pnpm lint:e2e`, `pnpm test`, `pnpm build:isolated`, `pnpm exec playwright test`, `pnpm test:e2e:mock`, `pnpm mock:check-bundle`; `pnpm test:db` solo con una BD aislada autorizada. Comparación con la auditoría: 550 unitarias, 149 E2E aprobadas, 13 omitidas y build OK.
