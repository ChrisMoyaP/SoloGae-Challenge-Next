# Procedimientos administrativos (RF-C7-09)

> Ciclo 7 · 2026-12-19. Hasta que exista el panel administrativo (ciclo 10), la organización opera el
> torneo con estos scripts. Se ejecutan **a mano** desde una copia del repositorio (Node ≥ 23.6, porque
> algunos importan módulos `.ts`). Ninguno se ejecuta automáticamente.

## 1. Reglas comunes

| Regla | Cómo se cumple |
|---|---|
| Verificación de destino | `--target <url>` (o `SOLOGAE_BASE_URL`). `localhost` = local; `*-git-*.vercel.app` o los hosts de `SOLOGAE_PREVIEW_HOSTS` = Preview; **cualquier otro host = producción, rechazado salvo `--production`** |
| Base de datos (sanciones, sorteo) | Por defecto **solo** la rama Neon aislada verificada (`E2E_DATABASE_URL`, misma verificación que `pnpm db:verify`). Producción solo con `--production` y la variable explícita `ADMIN_DATABASE_URL` |
| Confirmación | Toda escritura exige `--confirm`; sin él el script solo muestra lo que haría (simulación) |
| Responsable | Toda escritura exige `--actor "<nombre>"` |
| Secretos | Variables de entorno del sistema (nunca argumentos, nunca archivos del repositorio). Nunca se imprimen |
| Registro | Una línea JSON por ejecución en `.admin-logs/AAAA-MM.jsonl` (ignorado por git), sin secretos. Además, los endpoints registran en la base (`scheduled_job_runs`, tablas del cierre, del pozo y de la línea base) |
| Idempotencia | Repetir un procedimiento no duplica nada: el lease evita ejecuciones simultáneas; congelar el pozo, aprobar la línea base, aprobar el cierre y registrar el sorteo son de una sola vez |

Secretos por procedimiento:

| Procedimiento | Variable |
|---|---|
| Ingesta / snapshot manual, estado | `SNAPSHOT_SECRET` (estado también acepta `SCHEDULER_SECRET`) |
| Línea base, pozo, cierre | `ADMIN_CLOSURE_SECRET` |
| Sanciones, sorteo | `E2E_DATABASE_URL` (rama aislada) o `ADMIN_DATABASE_URL` + `--production` |

Ejemplo en PowerShell (los valores se pegan desde el gestor de contraseñas; no quedan en el historial
si se usa `Read-Host -AsSecureString` o el gestor de variables del sistema):

```powershell
$env:ADMIN_CLOSURE_SECRET = "<pegar>"
node scripts/admin/pool.mjs status --target https://<preview>-git-<rama>-<org>.vercel.app
```

## 2. Ingesta y snapshot manuales — `run-job.mjs`

```bash
node scripts/admin/run-job.mjs ingest   --target <url> --actor "Nombre" --confirm
node scripts/admin/run-job.mjs snapshot --target <url> --actor "Nombre" --confirm
```

- Llama a `POST /api/jobs/{ingest|snapshot}` (mismo proceso que el Worker). Si otra ejecución está en
  curso responde 409 y no hace nada (es seguro reintentar después).
- `incomplete` = quedó trabajo pendiente para la siguiente ejecución (deadline o fallos parciales).

## 3. Estado — `job-status.mjs` (solo lectura)

```bash
node scripts/admin/job-status.mjs --target <url>
```

Muestra, por trabajo, la última ejecución, fallos consecutivos y lease; capturas por franja (esperadas
vs. registradas), resumen de la línea base, pozo y alertas activas. `migrated: false` = faltan las
migraciones del ciclo 7.

## 4. Línea base — `baseline.mjs`

Desde el 15-ene 00:00 (hora de Chile), cada snapshot intenta capturar la línea base de los participantes
**pendientes o con error** con la hora real de lectura.

| Estado | Significado | Acción |
|---|---|---|
| `pending` / sin fila | Aún no se intenta | Esperar el siguiente snapshot o `baseline.mjs capture` |
| `captured` | Sin partidas SoloQ desde el inicio hasta la captura | Ninguna |
| `needs_review` | Jugó SoloQ (cola 420) entre el inicio y la captura, o una partida previa terminó después del inicio: el LP leído no es el del inicio | Revisar el historial y **resolver con evidencia** (el sistema no reconstruye LP) |
| `error` | Riot no respondió | Se reintenta solo; si persiste, resolver a mano |

```bash
node scripts/admin/baseline.mjs status  --target <url>
node scripts/admin/baseline.mjs capture --target <url> --actor "Nombre" --confirm
node scripts/admin/baseline.mjs resolve --target <url> --actor "Nombre" --confirm --riot-id "Nombre#TAG" \
     --tier GOLD --rank II --lp 40 --wins 10 --losses 8 --evidence "OP.GG y match-v5: LP al inicio 40"
node scripts/admin/baseline.mjs approve --target <url> --actor "Nombre" --confirm
```

- La aprobación exige que **todos** los participantes activos estén `captured` y **bloquea** las filas:
  ya no se sobrescriben y el snapshot deja de consultar el historial. Repetirla no cambia nada.
- La línea base es independiente del cierre (no modifica `tournament_closures`).
- Limitación conocida: match-v5 puede tardar unos minutos en listar una partida recién terminada; una
  captura muy temprana podría quedar `captured` sin verla. Revisar los casos dudosos antes de aprobar.

## 5. Pozo — `pool.mjs`

```bash
node scripts/admin/pool.mjs status --target <url>
node scripts/admin/pool.mjs freeze --target <url> --actor "Nombre" --confirm [--notes "..."]
```

- Pozo = participantes confirmados × $15.000; confirmado = inscripción no retirada
  (`competition_status <> 'withdrawn'`, sin el marcador `RETIRADO`), sin importar `active`.
- Solo se puede congelar **desde el inicio** (antes responde 409). Una vez por edición: repetirlo devuelve
  el congelado sin cambios. Después, el sitio y el cierre usan solo el pozo congelado.
- Hacerlo el 15-ene apenas comience el torneo, después de confirmar que la lista de participantes es la final.

## 6. Sanciones — `sanction.mjs`

```bash
node scripts/admin/sanction.mjs --riot-id "Nombre#TAG" --kind suspension --reason "Motivo" \
     --starts 2027-01-20T00:00:00-03:00 --ends 2027-01-22T00:00:00-03:00 --actor "Nombre" --confirm
```

- `kind`: `warning`, `suspension` (exige `--starts` y `--ends` con zona horaria), `prize_forfeit`,
  `disqualification`.
- **Nada es automático**: el script registra exactamente lo indicado. No cambia `competition_status`
  (si corresponde, se cambia aparte y de forma explícita en la base, con la misma verificación).
- Los cambios se ven en el sitio cuando expira la caché (≤ 5 min).

## 7. Sorteo de El Constante — `draw.mjs`

```bash
node scripts/admin/draw.mjs --seed "<semilla pública>" --candidate "A#TAG|Alias A" --candidate "B#TAG|Alias B"
node scripts/admin/draw.mjs ... --event-key "<startIso>|<endIso>" --actor "Nombre" --confirm
```

Reutiliza `runConstantDraw` y `recordConstantDraw` (`scripts/admin/draw-record.mjs`). Inmutable: un
sorteo por periodo. `constant-draw.mjs` sigue disponible (usa `DRAW_DATABASE_URL`, sin verificación de
destino), pero se recomienda `draw.mjs`.

## 8. Cierre del torneo — `closure.mjs`

```bash
node scripts/admin/closure.mjs status  --target <url>
node scripts/admin/closure.mjs capture --target <url> --actor "Nombre" --confirm
node scripts/admin/closure.mjs preview --target <url>
node scripts/admin/closure.mjs resolve --target <url> --actor "Nombre" --confirm --riot-id "Nombre#TAG" --unranked --evidence "..."
node scripts/admin/closure.mjs approve --target <url> --actor "Nombre" --confirm
```

Envoltorio de `/api/admin/closure` (ciclo 6, sin cambios). Procedimiento completo y criterios:
`docs/CIERRE_TORNEO.md`. Desde el ciclo 7 el cierre usa el **pozo congelado**.

## 9. Calendario sugerido

| Momento (hora de Chile) | Procedimiento |
|---|---|
| Antes del 15-ene | Migraciones (§MIGRACIONES), secretos, Worker con crons activos (`docs/CLOUDFLARE_SCHEDULER.md` §10) |
| 15-ene 00:00–01:00 | `job-status` → la línea base se captura sola; `pool.mjs freeze` |
| 15-ene (mañana) | `baseline.mjs status`; resolver `needs_review`/`error`; `baseline.mjs approve` |
| Durante el torneo | `job-status` diario; atender alertas; sanciones si corresponde |
| 16-feb 00:00 | Cierre: `closure.mjs capture` (dos lecturas), `preview`, `approve` |
| Después del cierre | Sorteo de El Constante si hay empate (`draw.mjs`) |
