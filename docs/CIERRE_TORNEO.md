# Cierre del torneo — procedimiento de la organización (RF-C6-14 / RF-C6-15)

Decisiones D1 (alternativa B) y D2 (procedimiento manual) del ciclo 6. La automatización queda para el ciclo 8.

## Requisitos previos

- Migración `scripts/sql/2026-12-c6-tournament-closure.sql` aplicada (ver `docs/MIGRACIONES.md`). Sin ella, el cierre
  figura "sin iniciar" y el sitio funciona como antes, pero no se puede capturar ni aprobar.
- `ADMIN_CLOSURE_SECRET` configurado en Vercel: solo servidor, al menos 32 caracteres y distinto de los demás secretos.
  Sin él, `/api/admin/closure` responde 401.
- Pozo: participantes confirmados × $15.000. **Desde el ciclo 7 (RF-C7-05)** el cierre usa el **pozo congelado al inicio** (`tournament_pool`, `scripts/admin/pool.mjs freeze`). Si no se congeló (p. ej. migración pendiente), la aprobación usa los participantes confirmados en ese momento (`competition_status <> 'withdrawn'`) y los resultados lo muestran como base "calculated". `NEXT_PUBLIC_PRIZE_CONFIRMED_PAYMENTS` se eliminó. El pozo queda fijado al aprobar. Los pasos del cierre pueden ejecutarse con `scripts/admin/closure.mjs` (`docs/PROCEDIMIENTOS_ADMIN.md` §8).

Todas las llamadas usan `Authorization: Bearer <ADMIN_CLOSURE_SECRET>` contra `/api/admin/closure`. Nunca pegues
el secreto en documentos, chats ni registros.

## Pasos (desde el 16-feb-2027 00:00, hora de Chile)

1. **Recordar la regla:** nadie puede iniciar partidas clasificatorias hasta que la organización confirme la captura.
2. **Captura:** `POST { "action": "capture" }`. Para cada participante se revisa en Riot:
   - si sigue en una partida iniciada antes del cierre → `pending_game` (se espera a que termine);
   - si su última partida terminó hace menos de 10 minutos → `pending_game` (Riot actualiza el LP);
   - si jugó o está jugando una partida de SoloQ iniciada después del cierre → `needs_review`;
   - si no → primera lectura `observed`.
3. **Confirmación:** repite `capture` al menos 10 minutos después. Una segunda lectura idéntica (liga, división, LP,
   victorias y derrotas) pasa a `captured`. Si cambió, se registra una nueva primera lectura. Repite hasta que no
   queden `observed`, `pending_game` ni `error`.
   - La operación es idempotente: nunca modifica una captura definitiva. Si responde `interrupted: true` (límite de
     tiempo), vuelve a ejecutarla y continúa donde quedó.
4. **Revisión administrativa** (`needs_review`): con evidencia (captura del cliente, VOD, historial),
   `POST { "action": "resolve", "gameName", "tagLine", "soloQ": { "tier", "rank", "lp", "wins", "losses" } | null, "evidence" }`.
   La evidencia es obligatoria (al menos 10 caracteres). No inventes ni reconstruyas LP sin evidencia: si no se
   puede determinar, la organización decide antes de aprobar.
5. **Estado:** `GET` muestra el estado del cierre y de cada participante (sin PUUID ni evidencias). Cuando todos
   están en `captured` o `manual`, el sitio usa ese rango y muestra "pendiente de aprobación".
6. **Vista previa:** `POST { "action": "preview" }` calcula ganadores y montos sin guardar nada.
7. **Empates:** si hay un empate pendiente (El Constante, Campeón o Top 2), regístralo con
   `scripts/admin/draw-record.mjs` antes de aprobar. La aprobación se rechaza mientras exista uno.
8. **Aprobación:** `POST { "action": "approve", "actor": "<nombre>", "confirm": true }`. Calcula los ganadores en el
   servidor, guarda ranking, estadísticas, ganadores, montos (asignados y pendientes) y una huella SHA-256 en
   `tournament_results`, y marca el cierre como aprobado. Repetirla devuelve lo ya aprobado, sin cambios.

Después de aprobar, `/api/leaderboard` y `/api/challenges` sirven los resultados congelados: ninguna partida ni
cambio posterior los modifica.

## Recuperación ante errores

- Errores transitorios de Riot → estado `error`; basta con repetir `capture`.
- Si la aprobación falla después de guardar los resultados, repetirla completa el cambio de estado con los
  resultados ya guardados.
- Revertir una aprobación no está soportado por la aplicación. Requiere una intervención manual en la base de datos,
  con respaldo y autorización.
