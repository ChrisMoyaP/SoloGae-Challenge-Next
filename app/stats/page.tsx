"use client"

import BannerMotto from "@/components/BannerMotto"
import ClosureNotice from "@/components/ClosureNotice"
import StatsPage from "@/components/StatsPage"
import { ChallengeBoards, PerfectGamesBoard } from "@/components/Challenges"
import { getEventConfig } from "@/constants/events"

export default function ChallengesStatsPage() {
  const event = getEventConfig()
  return (
    <main className="sg-container sg-ranking-page">
      <section className="sg-ranking-banner">
        <div>
          <span className="sg-hero-kicker">{event.name.toUpperCase()}</span>
          <h1 className="sg-hero-title" style={{ marginBottom: "0.4rem" }}>
            DESAFÍOS Y <span className="accent">ESTADÍSTICAS</span>
          </h1>
          <p className="sg-hero-desc" style={{ marginBottom: 0 }}>
            Líderes, clasificaciones y estadísticas de cada categoría. El pozo y las condiciones están en Premios.
          </p>
        </div>

        <BannerMotto
          lines={["DESAFÍOS", "RIVALIDAD", "SUPERACIÓN"]}
          style={{ margin: 0 }}
        />
      </section>

      {/* Pozo, distribución y condiciones de premios: página /premios. */}
      <section className="stats-challenges" aria-label="Desafíos">
        <ClosureNotice />
        <ChallengeBoards />
        <PerfectGamesBoard />
      </section>

      <h2 className="stats-page-heading">Estadísticas del torneo</h2>
      <StatsPage />
    </main>
  )
}
