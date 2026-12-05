"use client"

import BannerMotto from "@/components/BannerMotto"
import StatsPage from "@/components/StatsPage"

export default function ChallengesStatsPage() {
  return (
    <main className="sg-container sg-ranking-page">
      <section className="sg-ranking-banner">
        <div>
          <span className="sg-hero-kicker">SOLOGAE 2</span>
          <h1 className="sg-hero-title" style={{ marginBottom: "0.4rem" }}>
            DESAFÍOS Y <span className="accent">ESTADÍSTICAS</span>
          </h1>
          <p className="sg-hero-desc" style={{ marginBottom: 0 }}>
            Líderes por estadística, mejores días de cada participante y
            partidas en las que coincidieron.
          </p>
        </div>

        <BannerMotto
          lines={["DESAFÍOS", "RIVALIDAD", "SUPERACIÓN"]}
          style={{ margin: 0 }}
        />
      </section>

      <StatsPage />
    </main>
  )
}
