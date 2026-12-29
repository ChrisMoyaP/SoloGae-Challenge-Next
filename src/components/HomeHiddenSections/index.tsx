"use client"

/**
 * Secciones de Inicio ocultas en esta edición (RF-51: separadas para no cargarlas en el
 * bundle inicial). Se reactivan con FEATURES.homeHeroContent y SHOW_COMMUNITY_BANNER
 * en app/page.tsx; el contenido no cambió.
 */
import Link from "next/link"
import BannerMotto from "@/components/BannerMotto"
import FallbackImage from "@/components/FallbackImage"
import type { EventConfig } from "@/constants/events"
import { FEATURES, TOURNAMENTS_PATH } from "@/constants/features"
import { useEventPhase } from "@/hooks/useEventPhase"

const PHASE_BADGE = {
  before: "PRÓXIMAMENTE",
  active: "EN CURSO",
  finished: "FINALIZADO",
} as const

// Contenido del banner principal. Se reactiva con FEATURES.homeHeroContent = true.
export function HomeHeroContent({
  event,
  prizeLabel,
}: {
  event: EventConfig
  prizeLabel: string
}) {
  const phase = useEventPhase(event)

  return (
    <>
      <div className="sg-hero-content">
        <span className="sg-hero-kicker">{event.name.toUpperCase()}</span>
        <h1 className="sg-hero-title">
          GRANDES JUGADORES HACEN <span className="accent">HISTORIA</span>
        </h1>
        <p className="sg-hero-desc">
          Compite en desafíos, asciende en el ranking de SoloQ. Escala y
          supera a Diego en cantidad de juegos.
        </p>
        <div className="sg-hero-actions">
          <Link href="/ranking" className="sg-btn sg-btn-primary">
            Ver ranking
          </Link>
          {FEATURES.tournamentsPage && (
            <Link href={TOURNAMENTS_PATH} className="sg-btn sg-btn-secondary">
              Ver torneos
            </Link>
          )}
        </div>
      </div>

      <div className="sg-hero-visual">
        <div className="sg-hero-art-card">
          <FallbackImage
            src="/GaePicaro.png"
            alt="SoloGae Challenge"
            className="sg-hero-art-logo"
          />
          <div>
            <div className="sg-badge sg-badge-teal">
              {phase ? PHASE_BADGE[phase] : " "}
            </div>
            <div
              style={{
                fontWeight: 700,
                fontSize: "1.05rem",
                marginTop: "0.35rem",
              }}
            >
              {event.name}
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
              Pozo actual: {prizeLabel} CLP
            </div>
          </div>
        </div>

        <BannerMotto lines={["DISCIPLINA", "RIVALES", "PROGRESO", "TU HISTORIA"]} />
      </div>
    </>
  )
}

// RF-03: banner inferior "Una comunidad que nunca se detiene" deshabilitado en esta
// edición. Para reactivarlo basta con poner el flag en true (estilos en globals.css).

export function CommunityBanner() {
  return (
    <section className="sg-community-banner">
      <div>
        <h2 className="sg-community-title">
          UNA COMUNIDAD QUE NUNCA SE DETIENE
        </h2>
        <p className="sg-community-sub">
          Sigue las partidas en directo, revisa los duelos entre participantes
          y acompaña los streams oficiales.
        </p>
      </div>
      <Link href="/live" className="sg-btn sg-btn-purple">
        Juega. Compite. Evoluciona <span>→</span>
      </Link>
    </section>
  )
}
