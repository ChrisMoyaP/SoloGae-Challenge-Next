# Configurar una edición de SoloGae (RF-09)

Toda la información de la edición está centralizada. Ningún componente debe tener el nombre, las fechas o los montos escritos a mano.

## 1. Dónde vive cada dato

| Dato | Dónde | Cómo cambiarlo |
|---|---|---|
| Nombre visible (p. ej. "SoloGae 2") | `NEXT_PUBLIC_EVENT_NAME` | Variable de entorno + nuevo build |
| Inicio / fin del periodo | `NEXT_PUBLIC_EVENT_START` / `NEXT_PUBLIC_EVENT_END` (ISO 8601 con offset, fin exclusivo) | Variable de entorno + nuevo build |
| Estado (Próximamente / En curso / Finalizado) | Calculado desde las fechas (`getEventPhase`) | Automático |
| Zona horaria de referencia | `EVENT_TIME_ZONE = "America/Santiago"` en `src/constants/events.ts` | Código |
| Número de edición, inscripción, fechas anunciadas | `src/constants/edition.ts` | Código |
| Categorías de premios | `src/constants/prizes.ts` | Código |
| Pozo | Participantes confirmados × inscripción, congelado al inicio (ciclo 7) | `scripts/admin/pool.mjs freeze` (sin variable ni build) |
| Reglas de las categorías (mínimos, desempates) | `src/lib/challenges.ts`, `src/lib/activity.ts`, `src/lib/matchRules.ts` | Código (reglas confirmadas; `NEXT_PUBLIC_PRIZE_KDA_MIN_GAMES` ya no se usa) |
| Transmisiones en Inicio | `FEATURES.homeStreams` en `src/constants/features.ts` | Código |
| Dominios `parent` extra del reproductor de Twitch | `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS` (opcional, lista separada por comas; no es secreto) | Variable de entorno + nuevo build |

Las variables `NEXT_PUBLIC_*` se incrustan en el build: cambiarlas en Vercel **requiere redeploy**.

## 2. Datos confirmados de SoloGae 2 (ciclo 5, RF-115)

- Nombre: SoloGae 2
- Inicio: **15 de enero de 2027, 21:00** (hora de Chile).
- Término: **14 de febrero de 2027, 21:00** (exclusivo: una partida que empieza a esa hora no cuenta).
- Total: **30 días** exactos, que tocan 31 fechas de calendario (El Constante cuenta fechas).
- Inscripción: $15.000 CLP · Recolección de pagos desde el 10 de enero de 2027.
- En enero y febrero Chile continental está en horario de verano (UTC−3), por eso el offset es `-03:00`.
- Constante de referencia en el código: `OFFICIAL_EVENT_PERIOD` (`src/constants/edition.ts`), con pruebas
  en `src/constants/officialPeriod.test.ts`.

Valores **definitivos** para configurar en Vercel (acción manual de la organización; este ciclo no
modificó Vercel, `.env.local` ni `.env.example`):

```env
NEXT_PUBLIC_EVENT_NAME="SoloGae 2"
NEXT_PUBLIC_EVENT_START=2027-01-15T21:00:00-03:00
NEXT_PUBLIC_EVENT_END=2027-02-14T21:00:00-03:00
```

> El periodo de pruebas actual (noviembre de 2026) se mantiene en los entornos de prueba.

## 3. Procedimiento para una nueva edición

1. Definir nombre, fechas (con hora; recordar que el fin es exclusivo) e inscripción.
2. Actualizar `src/constants/edition.ts` (número, `ENTRY_FEE_CLP`, `ANNOUNCED_DATES`).
3. Revisar `src/constants/prizes.ts` (categorías, estados y reglas de asignación).
4. Configurar en Vercel `NEXT_PUBLIC_EVENT_NAME`, `NEXT_PUBLIC_EVENT_START` y `NEXT_PUBLIC_EVENT_END` (y, si aplica, `NEXT_PUBLIC_PRIZE_*`).
5. Preparar la base: seguir `help/procedures/reset-sologae2.md` (no se hace desde la app) y aplicar migraciones pendientes (`scripts/sql/`).
6. Redeploy. Las claves de caché incluyen el periodo, así que los datos de ediciones anteriores no se mezclan.
7. Verificar: `pnpm validate` y revisar `/`, `/ranking` y `/stats`.

## 4. Categorías de premios

Las seis categorías están definidas y activas (`src/constants/prizes.ts`): Campeón general (50 %),
Perseverancia ($15.000), El Constante ($15.000) y Especialista, Mejor KDA y Mejor Racha (un tercio
cada una del restante). Los criterios están en el reglamento (`/reglamento`). Las clasificaciones se
calculan en `src/lib/challenges.ts`; los **ganadores y montos finales** (exclusiones, desempate del
campeón, redistribución y premios compartidos) en una única función central,
`src/lib/prizeAllocation.ts` (ciclo 5), que la interfaz usa mediante `usePrizeAllocation`.

Resoluciones administrativas de empates persistentes (Campeón general y Perseverancia): se registran
a mano, al cierre, con `recordAdministrativeResolution` (`scripts/admin/draw-record.mjs`) en la tabla
`prize_draws`. El sorteo de El Constante sigue en `scripts/admin/constant-draw.mjs` y debe hacerse sobre
los **candidatos definitivos** que muestra el sitio (después de las exclusiones).

Para cambiar un criterio se requiere decisión de la administración: modificar la función pura,
sus pruebas, el reglamento y el texto de la tarjeta en `src/components/Challenges`.

## 5. Transmisiones de Twitch en Inicio (RF-73)

- El reproductor oficial (`player.twitch.tv`) exige que el dominio que lo embebe figure en `parent`.
  El sitio agrega automáticamente el dominio actual (`window.location.hostname`); si se sirve bajo
  varios dominios a la vez (p. ej. un dominio propio y `*.vercel.app`), basta con que cada uno sea el
  dominio actual de su visita. `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS` solo agrega dominios extra.
- Credenciales del servidor: `TWITCH_CLIENT_ID` y `TWITCH_CLIENT_SECRET` (nunca `NEXT_PUBLIC_*`).
  Sin ellas `/api/twitch/live` responde `status: "unconfigured"` y el banner muestra el estado vacío.
- Revisión manual pendiente (no automatizable sin Twitch real): con un participante realmente en
  directo, comprobar en producción que el video carga silenciado y que no aparece el error de `parent`.
