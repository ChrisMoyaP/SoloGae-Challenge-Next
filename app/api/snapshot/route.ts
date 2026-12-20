import { NextRequest, NextResponse } from "next/server"
import sql from "@/lib/db"
import { calcRankValue } from "@/utils/calcRankValue"
import { fetchRiotPlayerSoloQ } from "@/services/RiotServerService"
import { resolvePlatform } from "@/constants/regions"
import { isBearerAuthorized } from "@/lib/adminAuth"
import { getEventConfig, getEventPhase, getEventSnapshotDateRange, toEventDateString, type EventConfig } from "@/constants/events"
import { JobInfrastructureError, runScheduledJob } from "@/lib/ops/service"

/**
 * Snapshot diario de rank (tier/división/LP) desde Riot.
 *
 * - snapshot_date se calcula en America/Santiago y se envía explícito (no CURRENT_DATE
 *   del servidor/DB, que suele estar en UTC).
 * - Solo registra dentro de [EVENT_START, EVENT_END): antes del inicio o después del fin
 *   responde `skipped` sin llamar a Riot.
 * - Línea base: el snapshot del primer día del torneo NO se sobrescribe (ON CONFLICT DO
 *   NOTHING) para conservar el estado inicial capturado justo después del inicio. El resto
 *   de los días se actualiza (último valor del día).
 * - Ciclo 7: comparte el lease "snapshot" con /api/jobs/snapshot (Worker) y registra la ejecución
 *   en scheduled_job_runs. Su contrato (auth SNAPSHOT_SECRET y forma de la respuesta) no cambia;
 *   las capturas por franja y la línea base solo las hace /api/jobs/snapshot.
 */
export async function POST(req: NextRequest) {
  if (!isBearerAuthorized(req, [process.env.SNAPSHOT_SECRET])) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let cfg: EventConfig
  try {
    cfg = getEventConfig()
  } catch (err) {
    console.error("[snapshot] Configuración del evento inválida", err)
    return NextResponse.json({ error: "Configuración del evento inválida" }, { status: 500 })
  }

  const now = new Date()
  const phase = getEventPhase(now, cfg)
  if (phase !== "active") {
    return NextResponse.json({
      status: "skipped",
      phase,
      message: phase === "before"
        ? "El torneo aún no comienza: no se registran snapshots."
        : "El torneo terminó: no se registran snapshots posteriores al fin.",
    })
  }

  let result
  try {
    result = await runScheduledJob({
      job: "snapshot",
      source: "legacy-route",
      work: async () => {
        const snapshotDate = toEventDateString(now)
        const isBaselineDay = snapshotDate === getEventSnapshotDateRange(cfg).from

        // Obtener participantes activos
        const participants = await sql`
          SELECT p.id, p.game_name, p.tag_line, p.puuid, to_jsonb(p) ->> 'region' AS region FROM participants p WHERE p.active = true
        ` as { id: string; game_name: string; tag_line: string; puuid?: string | null; region?: string | null }[]

        let saved  = 0
        let kept   = 0
        let failed = 0
        const errors: string[] = []

        for (const p of participants) {
          try {
            const riotData = await fetchRiotPlayerSoloQ(p.game_name, p.tag_line, p.puuid, resolvePlatform(p.region))
            // RF-79: se guarda el PUUID si faltaba o si Riot rechazó el almacenado y se verificó por Riot ID.
            if (riotData.puuid && riotData.puuid !== p.puuid) {
              await sql`UPDATE participants SET puuid = ${riotData.puuid} WHERE id = ${p.id}`
            }
            const entry = riotData.soloQ

            if (!entry) {
              failed++
              errors.push(`${p.game_name}#${p.tag_line}: sin datos ranked`)
              continue
            }

            const rankValue = calcRankValue(entry.tier, entry.rank, entry.lp)

            const written = (isBaselineDay
              ? await sql`
                  INSERT INTO rank_snapshots (participant_id, tier, rank, lp, rank_value, snapshot_date)
                  VALUES (${p.id}, ${entry.tier}, ${entry.rank}, ${entry.lp}, ${rankValue}, ${snapshotDate}::date)
                  ON CONFLICT (participant_id, snapshot_date) DO NOTHING
                  RETURNING id
                `
              : await sql`
                  INSERT INTO rank_snapshots (participant_id, tier, rank, lp, rank_value, snapshot_date)
                  VALUES (${p.id}, ${entry.tier}, ${entry.rank}, ${entry.lp}, ${rankValue}, ${snapshotDate}::date)
                  ON CONFLICT (participant_id, snapshot_date)
                  DO UPDATE SET
                    tier       = EXCLUDED.tier,
                    rank       = EXCLUDED.rank,
                    lp         = EXCLUDED.lp,
                    rank_value = EXCLUDED.rank_value
                  RETURNING id
                `) as { id: string }[]
            if (written.length === 0) {
              kept++
              continue
            }
            saved++
          } catch (err) {
            failed++
            console.error("[snapshot] Error registrando snapshot", p.game_name, err)
            errors.push(`${p.game_name}#${p.tag_line}: error al consultar Riot o guardar el snapshot`)
          }
        }
        const payload = {
          status: "ok" as const,
          snapshotDate,
          baselineDay: isBaselineDay,
          total: participants.length,
          saved,
          keptBaseline: kept,
          failed,
          ...(errors.length > 0 && { errors }),
        }
        return {
          outcome: {
            status: failed > 0 ? ("incomplete" as const) : ("success" as const),
            errorCode: failed > 0 ? ("partial" as const) : null,
            summary: { snapshotDate, total: participants.length, saved, keptBaseline: kept, failed },
          },
          payload,
        }
      },
    })
  } catch (err) {
    if (err instanceof JobInfrastructureError) return NextResponse.json({ error: "No se pudo coordinar la ejecución" }, { status: 503 })
    throw err
  }
  if (result.kind === "busy") {
    return NextResponse.json(
      { status: "busy", message: "Otro snapshot está en curso: se omite.", leaseUntil: result.lease?.leaseUntil ?? null },
      { status: 409 },
    )
  }
  if (!result.payload) return NextResponse.json({ error: "Error interno durante el snapshot" }, { status: 500 })
  return NextResponse.json(result.payload)
}
