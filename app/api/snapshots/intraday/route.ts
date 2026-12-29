import { NextRequest, NextResponse } from "next/server"
import sql from "@/lib/db"
import { enforceRateLimit } from "@/lib/rateLimit"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"
import type { IntradaySnapshotsResponse, PlayerIntraday } from "@/types/Snapshot"

/**
 * Evolución de rango cada 30 min para el gráfico de Ranking.
 *
 * Reutiliza las capturas que el snapshot programado (Cloudflare, :00 y :30) ya guarda en
 * `rank_snapshot_captures`: no consulta Riot ni escribe nada. No se interpolan franjas
 * omitidas. Ventana: últimas `hours` horas (24 o 48), recortada al periodo del torneo.
 */
const ALLOWED_HOURS = new Set([24, 48])
const SLOT_MS = 30 * 60_000

interface CaptureRow {
  alias: string
  slot: string | Date
  captured_at: string | Date
  tier: string
  rank: string
  lp: number
  rank_value: number
}

const iso = (v: string | Date) => new Date(v).toISOString()

export async function GET(req: NextRequest) {
  const limited = enforceRateLimit(req, { bucketId: "api:snapshots:intraday", limit: 60, windowMs: 60_000 })
  if (limited) return limited

  const hoursParam = new URL(req.url).searchParams.get("hours") ?? "24"
  const hours = Number(hoursParam)
  if (!/^\d+$/.test(hoursParam) || !ALLOWED_HOURS.has(hours)) {
    return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 })
  }

  const cfg = getEventConfig()
  const nowMs = Date.now()
  // La clave cambia con cada franja: una captura nueva nunca queda tapada más de lo que dura la caché.
  const slotKey = Math.floor(nowMs / SLOT_MS)
  const toMs = Math.min(nowMs, cfg.end.getTime())
  const fromMs = Math.max(toMs - hours * 3_600_000, cfg.start.getTime())

  try {
    const body = await withServerCache(
      eventCacheKey(`api:snapshots:intraday:${hours}:${slotKey}`, cfg),
      120,
      async (): Promise<IntradaySnapshotsResponse> => {
        const rows = (fromMs >= toMs
          ? []
          : await sql`
              SELECT p.alias, c.slot, c.captured_at, c.tier, c.rank, c.lp, c.rank_value
              FROM rank_snapshot_captures c
              JOIN participants p ON p.id = c.participant_id
              WHERE p.active = true
                AND c.slot >= ${new Date(fromMs).toISOString()}::timestamptz
                AND c.slot <= ${new Date(toMs).toISOString()}::timestamptz
              ORDER BY p.alias ASC, c.slot ASC
            `) as CaptureRow[]
        const map = new Map<string, PlayerIntraday>()
        for (const r of rows) {
          if (!map.has(r.alias)) map.set(r.alias, { alias: r.alias, points: [] })
          map.get(r.alias)!.points.push({
            slot: iso(r.slot), capturedAt: iso(r.captured_at), tier: r.tier, rank: r.rank, lp: Number(r.lp), rankValue: Number(r.rank_value),
          })
        }
        return { hours, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), players: [...map.values()] }
      },
    )
    return NextResponse.json(body, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } })
  } catch (err) {
    // Sin la tabla (migración del ciclo 7 pendiente) el gráfico sigue con la vista diaria.
    if ((err as { code?: string })?.code === "42P01") {
      return NextResponse.json({ hours, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), players: [] })
    }
    console.error("[snapshots/intraday] Error consultando capturas", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "No se pudo obtener la evolución" }, { status: 500 })
  }
}
