import type { Metadata } from "next"
import BannerMotto from "@/components/BannerMotto"
import { PrizeConditions, PrizePoolSummary } from "@/components/Challenges"
import { LoadingGroup } from "@/components/Skeleton"
import { getEventConfig } from "@/constants/events"
import { getPreStartParticipants } from "@/lib/ops/pool"

export const metadata: Metadata = {
  title: "Premios | SoloGae",
  description: "Pozo del torneo, distribución por categoría y condiciones de obtención de los premios de SoloGae.",
}

/**
 * Premios: pozo total (estimado o congelado), distribución por categoría, condiciones de obtención,
 * reparto, redistribución y acumulación. Contenido trasladado desde Desafíos; mismos componentes y cálculos.
 */
export default async function PrizesPage() {
  const event = getEventConfig()
  const preStart = await getPreStartParticipants(event)
  return (
    <main className="sg-container sg-ranking-page">
      <section className="sg-ranking-banner">
        <div>
          <span className="sg-hero-kicker">{event.name.toUpperCase()}</span>
          <h1 className="sg-hero-title" style={{ marginBottom: "0.4rem" }}>
            PREMIOS Y <span className="accent">POZO</span>
          </h1>
          <p className="sg-hero-desc" style={{ marginBottom: 0 }}>
            Pozo del torneo, distribución por categoría y condiciones para obtener cada premio.
          </p>
        </div>
        <BannerMotto lines={["PREMIOS", "MÉRITO", "TRANSPARENCIA"]} style={{ margin: 0 }} />
      </section>

      <section className="stats-challenges" aria-label="Premios del torneo">
        <LoadingGroup><PrizePoolSummary preStart={preStart} /></LoadingGroup>
        <PrizeConditions />
      </section>
    </main>
  )
}
