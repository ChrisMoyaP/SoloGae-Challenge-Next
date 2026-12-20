# Ciclo 6 — Guía de validación manual

Validación visual de las reglas del ciclo 6 **sin datos reales**: usa el modo simulación (`pnpm dev:mock`, solo en
desarrollo local; ver `docs/MODO_SIMULACION.md`). No ejecutes `pnpm dev` ni `pnpm dev:mock` mientras corre la suite E2E.

## Preparación

1. `pnpm install` (si hace falta) y `pnpm dev:mock`.
2. Abre la URL que indica la consola (por defecto `http://localhost:3101`) y usa el panel flotante de simulación para cambiar de escenario.

## 1. Desafíos (`/stats`)

| Paso | Escenario | Resultado esperado |
|---|---|---|
| 1.1 | Mitad del torneo | Hay **seis tarjetas**: Campeón general, Top 2, El Constante, Mejor Racha, Especialista (OTP) y Mejor KDA. No aparece Perseverancia |
| 1.2 | Mitad del torneo | Tarjeta Top 2: "Segundo lugar del ranking al cierre del torneo."; clasificación desde el segundo habilitado; "Candidato provisional" |
| 1.3 | Mitad del torneo | Especialista: sin el aviso "aún no llegan a 50 partidas"; aparecen jugadores con menos de 50 partidas con su campeón |
| 1.4 | Mitad del torneo | Mejor KDA: "Mayor KDA acumulado con al menos 100 partidas."; el desplegable de pendientes dice "las 100 partidas" |
| 1.5 | Finalizado | Top 2 muestra "Ganador: …" y es distinto del campeón general |
| 1.6 | Finalizado | Si el Top 2 lidera Racha, OTP o KDA, también gana esa categoría; nunca gana El Constante. Un ganador de Racha, OTP o KDA que no es Top 1 ni Top 2 **sí** puede ganar El Constante (D7) |
| 1.7 | Cualquiera | El botón ⓘ del pozo muestra: "Top 2: $30.000. El Constante: $15.000.", el saldo en partes iguales entre Mejor Racha, Especialista y Mejor KDA. **No** aparece una línea de invitados |
| 1.8 | Panel → "Fijar pagos confirmados" = 20 | Pozo $300.000: Campeón $150.000 · Top 2 $30.000 · El Constante $15.000 · Racha, OTP y KDA $35.000 cada uno |
| 1.9 | Panel → "Fijar pagos confirmados" = 5 | Aviso "Pozo insuficiente (5 inscripciones)"; Campeón $37.500 · Top 2 $30.000 · El Constante $7.500 con "Reducido por pozo insuficiente (de $15.000)" · Racha, OTP y KDA "$0 por pozo insuficiente" (D3) |
| 1.10 | Panel → "Fijar pagos confirmados" = 6 | Pozo $90.000: 45.000 / 30.000 / 15.000; Racha, OTP y KDA en $0 marcados |
| 1.10b | Finalizado | Línea "Asignado a ganadores definitivos: … · Pendiente de resolución: …"; el campeón nunca supera el 50 % (D8) |
| 1.11 | Móvil (≤ 768 px) | Las seis tarjetas se apilan sin desbordes horizontales |

## 2. Perfil de un participante

| Paso | Resultado esperado |
|---|---|
| 2.1 | "Progreso en desafíos" tiene seis filas, con **Top 2** en la segunda; no aparece Perseverancia |
| 2.2 | Especialista muestra el campeón con más victorias, sin el texto "faltan N" |

## 3. Reglamento (`/reglamento`)

| Paso | Resultado esperado |
|---|---|
| 3.1 | §2: cuenta nueva **recomendada, no obligatoria**; se admite cuenta secundaria o existente de Platino 1 o inferior al inscribirse, salvo aprobación expresa; sin Elo mínimo; máximo Maestro 100 LP (historial de la principal); principal obligatoria; revisión manual; prohibido compartir; sin cambio de cuenta. No aparece "temporada competitiva completa" |
| 3.1b | Índice con 14 secciones (9 Sanciones generales, 10 Prohibición de DuoQ, 11 Efecto de las suspensiones, 12 Abandonos, 13 Consultas, 14 Aceptación) y "Descargar el reglamento (PDF)" |
| 3.1c | §10: DuoQ con cualquier jugador, participe o no; hasta tres partidas seguidas no es sanción automática; coincidencia casual sin sanción; DuoQ con otra cuenta permitido; revisión manual |
| 3.1d | §13: evidencia recomendada (partida, fecha, contexto, capturas o VOD). §14: aceptación, situaciones excepcionales sin efecto retroactivo, sin respaldo de Riot Games |
| 3.1e | "Descargar el reglamento en PDF" descarga `reglamento-sologae-2.pdf`: 7 páginas, mismo formato del original y mismas reglas de la web (cuenta nueva recomendada, OTP sin mínimo, KDA 100, El Constante sin Top 1/Top 2, campeón 50 %, pozo insuficiente, cierre) y **sin** invitados. Sin aviso de diferencias en la web |
| 3.1f | §2: la cuenta principal solo con aprobación expresa; §11: una suspensión, por sí sola, no quita el derecho a premios |
| 3.2 | §3 y §5: no hay referencias a invitados; "El pozo se forma con la inscripción de $15.000 CLP de cada participante confirmado"; ejemplos expresados en participantes (20 → $300.000; 5 → $75.000) |
| 3.3 | §5: tabla con Top 2 ($30.000) y El Constante ($15.000); ejemplo con 20 pagos (35.000 × 3); subsección "Pozo insuficiente" con el orden de prioridad y el ejemplo de 5 pagos; "El Campeón general conserva su 50 %" |
| 3.4 | §6: sección Top 2; Especialista sin mínimo; Mejor KDA "al menos 100 partidas válidas"; no hay sección Perseverancia |
| 3.5 | §7: cuatro reglas de acumulación (Top 1, Top 2, individuales y El Constante) |
| 3.6 | §10 (antes subsección de §8): DuoQ (prohibido, coincidencias no son infracción, revisión manual con VODs, suspensión de un día sin descuento de LP) |
| 3.7 | §9 Sanciones generales: fila "DuoQ intencional confirmado → Suspensión de un día" |

## 4. Cierre del torneo (D1/D2) — panel «Cierre del torneo»

| Paso | Acción | Resultado esperado |
|---|---|---|
| 4.1 | Escenario **Cierre pendiente** | `/stats` y `/ranking`: aviso "El torneo terminó. Los resultados son provisionales…"; resultados "Candidato provisional" |
| 4.2 | Panel → **Capturar (1.ª lectura)** | Estado "Captura en curso"; los resultados siguen provisionales |
| 4.3 | Panel → **Confirmar (+11 min)** | Estado "Rango capturado"; aviso "pendientes de la aprobación"; resultados "Ganador: …" |
| 4.4 | Panel → **Aprobar cierre** | Aviso "Resultados definitivos aprobados… congelados" en `/ranking` y `/stats` |
| 4.5 | Tras aprobar: descalificar a un participante o adelantar la fecha | El ranking y los ganadores no cambian |
| 4.6 | Panel → **Reiniciar cierre** y luego **Aprobar cierre** | Error "Primero ejecuta la captura del cierre." |
| 4.7 | Escenario **Empate en El Constante** → **Aprobar cierre** | Rechazado: "Hay empates pendientes…"; tras **Sortear El Constante**, la aprobación funciona |

## 5. Base de datos aislada (D11) — pasos para la organización

1. En Neon, crea una **rama** nueva a partir de un proyecto de pruebas (preferentemente vacío o con datos ficticios; nunca la rama de producción) y llámala `testing`.
2. Copia su cadena de conexión **solo** en tu `.env.local` como `E2E_DATABASE_URL` (no la compartas ni la subas al repositorio).
3. `pnpm db:migrate:testing` — aplica todas las migraciones, incluida `2026-12-c6-tournament-closure.sql`. El script aborta si el destino no se verifica como `testing`.
4. `pnpm test:db` — ejecuta las pruebas @db (`tests/db/closure.db.test.ts` y las anteriores) con datos ficticios que se limpian al final.
5. Para producción: respaldo, revisión y autorización; aplicar los archivos en el orden de `docs/MIGRACIONES.md` antes del 16-feb-2027.

## 6. Pendiente de validar en ambientes reales (fuera de este ciclo)

- Captura real contra Riot el 16-feb-2027 (con `ADMIN_CLOSURE_SECRET` configurado en Vercel).
- Pozo: hasta el congelamiento del ciclo 7 (RF-C7-11), la estimación cuenta a los participantes activos; `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` puede fijar la cantidad de participantes confirmados como solución transitoria.
- `pnpm test:db` en una rama Neon aislada (D11, pasos de la sección 5).
