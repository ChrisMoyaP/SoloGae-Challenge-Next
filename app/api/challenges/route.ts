import { NextResponse } from "next/server"
import { withServerCache } from "@/lib/serverCache"
import { eventCacheKey, getEventConfig } from "@/constants/events"
import { computeChallengesResponse } from "@/lib/challengesServer"
import { getFrozenResults, getPublicClosure } from "@/lib/closure/service"
import { getPublicPool } from "@/lib/ops/pool"
import type { ChallengesResponse } from "@/types/Challenges"

/**
 * Clasificaciones de desafíos (RF-61, RF-66…RF-72). Lógica en src/lib/challengesServer.ts.
 * No consulta Riot: solo partidas ya ingeridas dentro del periodo del torneo.
 *
 * RF-C6-14/15: incluye el estado público del cierre. Con el cierre aprobado se sirven las
 * clasificaciones congeladas al aprobar (resultados persistidos); ninguna partida posterior las
 * modifica.
 *
 * RF-C7-05: incluye el pozo (congelado o participantes confirmados) calculado en el servidor.
 */
export async function GET() {
  const cfg = getEventConfig()

  try {
    const frozen = await getFrozenResults(cfg)
    if (frozen) {
      const [closure, pool] = await Promise.all([getPublicClosure(cfg), getPublicPool(cfg)])
      return NextResponse.json({ ...frozen.challenges, closure, pool } satisfies ChallengesResponse, {
        headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
      })
    }
    const [body, closure, pool] = await Promise.all([
      withServerCache(eventCacheKey("api:challenges", cfg), 120, () => computeChallengesResponse(cfg)),
      getPublicClosure(cfg),
      getPublicPool(cfg),
    ])

    // 10 min en la CDN: cada cálculo lee todas las partidas (Neon gratis: 5 GB de lectura al mes).
    return NextResponse.json({ ...body, closure, pool } satisfies ChallengesResponse, {
      headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=240" },
    })
  } catch (err) {
    console.error("[challenges] Error calculando desafíos", err instanceof Error ? err.name : "desconocido")
    return NextResponse.json({ error: "No se pudieron calcular los desafíos" }, { status: 500 })
  }
}
