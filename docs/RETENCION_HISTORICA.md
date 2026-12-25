# Estrategia futura de retención histórica (RF-129)

> **Solo documentación.** En este ciclo **no** se implementa archivado, eliminación ni perfiles
> históricos, no se borran datos y no se ejecutan migraciones. Este documento describe cómo podría
> abordarse más adelante, cuando la organización lo decida.

## Situación actual

- Cada edición se distingue por su periodo (`NEXT_PUBLIC_EVENT_START/END`); las claves de caché incluyen
  el periodo, así que las ediciones no se mezclan en el sitio.
- Las tablas (`participants`, `rank_snapshots`, `match_participants`, `participant_sanctions`,
  `prize_draws`, `participant_sync_status`) conservan los datos sin eliminación automática.
- `match_participants` guarda también el Riot ID, el campeón, el equipo y las estadísticas mínimas (SoloGae Score) de los **otros jugadores** de
  cada partida (personas ajenas al torneo).
- Los mensajes de contacto no se guardan en la base: se conservan en el correo de la organización hasta
  12 meses después de resolver la consulta (decisión del ciclo 5, aplicada manualmente).

## Propuesta por etapas (no implementada)

1. **Cierre de edición.** Al publicar los resultados finales, exportar un resumen inmutable (ranking
   final, ganadores, montos, resoluciones y sorteos) como registro público de la edición.
2. **Minimización de terceros.** Tras un plazo por definir desde el cierre, quitar o seudonimizar los
   nombres de Riot ID de los jugadores que no participan en SoloGae, conservando solo lo necesario para
   las estadísticas agregadas.
3. **Datos de participantes.** Conservar el historial competitivo mientras se publiquen los resultados
   de la edición; atender solicitudes de supresión caso a caso, respetando la integridad de los resultados
   publicados.
4. **Sanciones.** Conservar el registro interno solo el tiempo necesario para aplicar el reglamento en
   ediciones siguientes (plazo por definir); su detalle nunca se publica.
5. **Implementación técnica futura.** Un script administrativo revisable (sin ejecución automática),
   con prueba previa en la base de testing y respaldo, del mismo modo que las migraciones de
   `scripts/sql/`.

## Decisiones necesarias antes de implementar

- Plazo para minimizar los datos de otros jugadores.
- Plazo de conservación de sanciones y del historial de participantes.
- Formato y lugar de publicación del registro de cada edición.
- Validación jurídica (ver `docs/PENDIENTES_LEGALES.md`, punto 3).
