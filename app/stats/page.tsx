"use client"

import { useEffect, useState } from "react"
import BannerMotto from "@/components/BannerMotto"
import ClosureNotice from "@/components/ClosureNotice"
import StatsPage from "@/components/StatsPage"
import { LoadingGroup } from "@/components/Skeleton"
import { ChallengeBoards } from "@/components/Challenges"
import { getEventConfig } from "@/constants/events"

const TABS = [
  { id: "desafios", label: "Desafíos" },
  { id: "estadisticas", label: "Estadísticas" },
] as const

export default function ChallengesStatsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("desafios")
  // La pestaña va en la dirección (#estadisticas) para enlazarla y conservarla al recargar.
  useEffect(() => {
    if (window.location.hash === "#estadisticas") setTab("estadisticas")
  }, [])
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
      <ClosureNotice />
      <nav className="stats-tabs" aria-label="Secciones de desafíos y estadísticas">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`day-tab${tab === t.id ? " active" : ""}`}
            aria-pressed={tab === t.id}
            onClick={() => {
              setTab(t.id)
              window.history.replaceState(null, "", `#${t.id}`)
            }}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <section hidden={tab !== "desafios"} aria-label="Desafíos">
        <LoadingGroup><ChallengeBoards /></LoadingGroup>
      </section>
      <section hidden={tab !== "estadisticas"} aria-label="Estadísticas del torneo">
        <LoadingGroup><StatsPage /></LoadingGroup>
      </section>
    </main>
  )
}
