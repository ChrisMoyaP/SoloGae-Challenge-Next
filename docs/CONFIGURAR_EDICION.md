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
| Pagos confirmados (pozo confirmado) | `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` (opcional) | Variable de entorno + nuevo build |
| Reglas de las categorías (mínimos, desempates) | `src/lib/challenges.ts`, `src/lib/activity.ts`, `src/lib/matchRules.ts` | Código (reglas confirmadas; `NEXT_PUBLIC_PRIZE_KDA_MIN_GAMES` ya no se usa) |
| Transmisiones en Inicio | `FEATURES.homeStreams` en `src/constants/features.ts` | Código |
| Dominios `parent` extra del reproductor de Twitch | `NEXT_PUBLIC_TWITCH_PARENT_DOMAINS` (opcional, lista separada por comas; no es secreto) | Variable de entorno + nuevo build |

Las variables `NEXT_PUBLIC_*` se incrustan en el build: cambiarlas en Vercel **requiere redeploy**.

## 2. Datos confirmados de SoloGae 2

- Nombre: SoloGae 2
- Inicio: 15 de enero de 2027 · Fin: 15 de febrero de 2027
- Inscripción: $15.000 CLP · Recolección de pagos desde el 10 de enero de 2027

**Pendiente de definición (no se inventó):**
- Hora exacta de inicio y de cierre.
- Si el 15 de febrero está **incluido** en el torneo. El fin es exclusivo, así que:
  - Si se incluye el 15-feb completo: `NEXT_PUBLIC_EVENT_END=2027-02-16T00:00:00-03:00`.
  - Si el torneo termina al empezar el 15-feb: `NEXT_PUBLIC_EVENT_END=2027-02-15T00:00:00-03:00`.
- En enero y febrero Chile continental está en horario de verano (UTC−3), por eso el offset es `-03:00`.

Ejemplo **provisional** (confirmar la hora antes de usarlo):

```env
NEXT_PUBLIC_EVENT_NAME="SoloGae 2"
NEXT_PUBLIC_EVENT_START=2027-01-15T00:00:00-03:00
NEXT_PUBLIC_EVENT_END=2027-02-16T00:00:00-03:00
```

> El periodo de pruebas actual (noviembre de 2026) se mantiene. No se cambiaron `.env.local`, `.env.example` ni datos en Neon.

## 3. Procedimiento para una nueva edición

1. Definir nombre, fechas (con hora y si el último día se incluye) e inscripción.
2. Actualizar `src/constants/edition.ts` (número, `ENTRY_FEE_CLP`, `ANNOUNCED_DATES`).
3. Revisar `src/constants/prizes.ts` (categorías, estados y reglas de asignación).
4. Configurar en Vercel `NEXT_PUBLIC_EVENT_NAME`, `NEXT_PUBLIC_EVENT_START` y `NEXT_PUBLIC_EVENT_END` (y, si aplica, `NEXT_PUBLIC_PRIZE_*`).
5. Preparar la base: seguir `help/procedures/reset-sologae2.md` (no se hace desde la app) y aplicar migraciones pendientes (`scripts/sql/`).
6. Redeploy. Las claves de caché incluyen el periodo, así que los datos de ediciones anteriores no se mezclan.
7. Verificar: `pnpm validate` y revisar `/`, `/ranking` y `/stats`.

## 4. Categorías de premios (ciclo 2)

Las seis categorías están definidas y activas (`src/constants/prizes.ts`): Campeón general (50 %),
Perseverancia ($15.000), El Constante ($15.000) y Especialista, Mejor KDA y Mejor Racha (un tercio
cada una del restante). Los criterios están en el reglamento (`/reglamento`) y su cálculo en
`src/lib/challenges.ts` (funciones puras con pruebas).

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
