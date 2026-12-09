# Integración del ciclo 4 en la rama DEMO (`feature/sologae-demo`)

Esta rama (`feature/legal-y-contacto`, desde develop) **no** contiene `DEMO_MODE` ni los cambios de
RF-101. Durante el ciclo 4 no se modificó `feature/sologae-demo`, no se fusionó nada y no se desplegó.
Este documento describe lo que deberá hacerse después, con autorización.

## 1. Cómo integrar

1. Integrar primero el ciclo 4 en develop (revisión + merge del PR de esta rama).
2. En `feature/sologae-demo`: `git merge develop` (o rebase, según la política del equipo).
3. Conflictos esperables:
   - `src/components/Footer/index.tsx` y `src/constants/site.ts` (si RF-101 los modificó): conservar
     `RiotLegalNotice` y `LEGAL_ROUTES.contact = "/contacto"`.
   - `src/components/PlayerProfile/index.tsx`, `src/components/HomeStreams/index.tsx`: conservar los
     componentes `SimulatedStatsNotice` / `RealStreamNotice`.
   - `src/types/*`: las respuestas públicas ya no tienen `puuid` (RF-109). Si la capa DEMO genera datos
     con `puuid` en `data` o en `participants`, quitarlo para que compile.
   - `src/mock/server/store.ts`: el estado ahora incluye `contact: { mode }`.

## 2. Adaptaciones específicas de RF-113

En develop los indicadores existen pero están apagados (`src/constants/dataSource.ts`, constantes
`false`). En la rama DEMO:

```ts
// src/constants/dataSource.ts (solo en feature/sologae-demo)
import { DEMO_MODE } from "@/constants/demo" // nombre real según RF-101
export const DATA_SOURCE_NOTICES = {
  simulatedStats: DEMO_MODE,
  realStreamWithSimulatedStats: DEMO_MODE,
} as const
```

- Mantener el indicador global existente "DEMO · Datos de prueba".
- Perfil: `SimulatedStatsNotice` ya está ubicado sobre el nombre del jugador. Debe verse en **todos**
  los perfiles en DEMO (todas las estadísticas son ficticias), incluido el del streamer real.
- Reproductor de Inicio: `RealStreamNotice` ya está sobre el iframe ("Transmisión real de Twitch").
- Lugares adicionales a evaluar en DEMO (no se tocaron en develop): tarjeta lateral del stream,
  ranking y desafíos (el indicador global puede bastar).
- **No** escribir el nombre del canal ni datos del streamer en componentes: la relación
  stream real ↔ participante ficticio debe seguir viviendo solo en los datos de la DEMO.
- Revisar textos que mencionen "Riot" junto a datos ficticios (p. ej. "Actualizando información" ya
  no menciona Riot API). La DEMO no debe presentar datos ficticios como si vinieran de Riot.

## 3. Bloquear el envío real de correos en la DEMO

El formulario debe verse, pero nunca enviar. Hacer **ambas** cosas (defensa en profundidad):

1. **Configuración**: en el proyecto Vercel de la DEMO no definir `RESEND_API_KEY`,
   `CONTACT_TO_EMAIL` ni `CONTACT_FROM_EMAIL`, y fijar `CONTACT_ENABLED=false`.
2. **Código** (solo en la rama DEMO), al inicio de `POST` y `GET` en `app/api/contact/route.ts`:

   ```ts
   if (DEMO_MODE) {
     // GET → { enabled: false }; POST → 503 { status: "unavailable" }
   }
   ```

   Opcional: un texto específico en la DEMO ("En la demostración el formulario no envía mensajes")
   pasando una prop a `ContactForm` en lugar de `CONTACT_UNAVAILABLE_TEXT`.
3. El middleware de la DEMO que bloquea escrituras (si RF-101 lo tiene) debe incluir `POST /api/contact`.

## 4. Comprobar que no se debilita el aislamiento

- `pnpm build:isolated && pnpm mock:check-bundle` sigue en verde.
- Buscar en el bundle de la DEMO que no aparezcan `re_`, `RESEND_API_KEY`, `CONTACT_TO_EMAIL` ni correos reales.
- `curl -X POST https://<demo>/api/contact -H "content-type: application/json" -d '{...válido...}'` → **503**.
- `GET https://<demo>/api/contact` → `{"enabled":false}`.
- Las respuestas públicas de la DEMO no contienen `"puuid"` (repetir la prueba
  `src/mock/server/publicPrivacy.test.ts` contra la capa de datos de la DEMO).
- El indicador "Estadísticas simuladas para esta demostración" **no** aparece en develop/producción
  (prueba `tests/e2e/req-rf110-presentacion.spec.ts`, bloque REQ-RF-113).

## 5. Pruebas antes de actualizar Vercel (DEMO)

```bash
pnpm typecheck && pnpm lint && pnpm lint:e2e && pnpm test
pnpm build:isolated && pnpm mock:check-bundle
pnpm test:e2e            # incluye req-rf102/103/104/108/110 del ciclo 4
pnpm test:e2e:mock
pnpm audit --prod
```

Más, en la DEMO: prueba E2E nueva que verifique (a) formulario visible y deshabilitado, (b) POST
rechazado, (c) avisos de datos simulados visibles en perfil y reproductor.

## Pendiente de integración DEMO

| Parte | Motivo |
|---|---|
| Activar `DATA_SOURCE_NOTICES` con `DEMO_MODE` | `DEMO_MODE` no existe en esta rama |
| Bloqueo de `/api/contact` por código en DEMO | Idem |
| Pruebas visuales de los avisos activos | Solo verificables en la rama DEMO (en develop se probó el componente con Testing Library) |

---

## Ciclo 5 — adaptaciones para la rama DEMO

No se modificó `feature/sologae-demo`. Al integrar el ciclo 5 (después del ciclo 4):

1. **Asignación de premios (`src/lib/prizeAllocation.ts`, `usePrizeAllocation`).** Es una función pura
   del cliente que combina `/api/leaderboard` y `/api/challenges`. Si la DEMO sirve datos propios para
   esas rutas, deben incluir los campos nuevos de `/api/challenges`: `specialistMinGames`,
   `specialistPending` y `resolutions` (`{ champion, perseverance }`, normalmente `null`). Sin ellos la
   interfaz funciona, pero sin la lista de "faltan N partidas" del Especialista.
2. **Datos simulados (`mocks/generate.ts`).** El ciclo 5 agrega 5 perfiles (OTP 49/50/51, Variado 130 y
   Suspensión Múltiple) con un generador aleatorio propio: los 20 perfiles anteriores no cambian (mismo
   hash). Si la DEMO genera sus propios datos, decidir si incorpora estos perfiles; las pruebas de la DEMO
   que esperen exactamente 20 participantes deberán pasar a 25.
3. **Emulador SQL (`src/mock/server/sql.ts`).** El manejador `sorteo-constante` se reemplazó por
   `registros-premios` (categorías `constant`, `champion` y `perseverance`) y se agregó `suspensiones`.
   Conservar ambos si la DEMO tiene un emulador propio.
4. **Ranking (`app/api/leaderboard/route.ts`).** Ahora carga suspensiones y descuenta partidas
   suspendidas; ante igualdad de rango y LP ordena por win rate exacto y victorias. Resolver conflictos
   conservando estos dos cambios.
5. **Modo Cine (`src/components/HomeStreams`).** Solo CSS y estado local; compatible con
   `RealStreamNotice`. Si la DEMO modifica `HomeStreams`, conservar que el `<iframe>` mantenga su
   posición en el árbol (los botones de modo van después del `<aside>`).
6. **Páginas legales.** Reglamento, términos y privacidad fueron reescritos con decisiones confirmadas;
   en conflictos, conservar la versión del ciclo 5.
7. **Nada específico de la DEMO (ni de Flyypy) se incorporó a develop.**
