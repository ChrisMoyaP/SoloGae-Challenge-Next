import { redirect } from "next/navigation"
import BannerMotto from "@/components/BannerMotto"
import LiveGamesPage from "@/components/LiveGamesPage"
import RightPanel from "@/components/RightPanel"
import { FEATURES } from "@/constants/features"

// Sección Torneos oculta temporalmente: el acceso directo redirige a Inicio.
// Para reactivarla basta con FEATURES.tournamentsPage = true (src/constants/features.ts).
export default function LiveTournamentPage() {
  if (!FEATURES.tournamentsPage) redirect("/")
  return <LiveTournamentContent />
}

function LiveTournamentContent() {
  return (
    <main className="sg-container sg-ranking-page">
      <section className="sg-ranking-banner">
        <div>
          <span className="sg-hero-kicker">TORNEO EN DIRECTO</span>
          <h1 className="sg-hero-title" style={{ marginBottom: "0.4rem" }}>
            PARTIDAS EN <span className="accent">VIVO</span> & STREAMS
          </h1>
          <p className="sg-hero-desc" style={{ marginBottom: 0 }}>
            Monitoreo en tiempo real de las partidas activas en el servidor LAS
            y transmisiones de Twitch.
          </p>
        </div>

        <BannerMotto
          lines={["TIEMPO REAL", "ESPECTADOR", "EN DIRECTO"]}
          style={{ margin: 0 }}
        />
      </section>

      <section className="sg-home-split">
        <div className="sg-card">
          <div className="sg-section-header">
            <div className="sg-section-title-group">
              <h2 className="sg-section-title">Partidas activas en Riot LAS</h2>
              <span className="sg-badge sg-badge-live">● Live</span>
            </div>
          </div>
          <LiveGamesPage />
        </div>

        <div className="sg-card">
          <div className="sg-section-header">
            <div className="sg-section-title-group">
              <h2 className="sg-section-title">Streams en Twitch</h2>
              <span className="sg-badge sg-badge-tournament">Comunidad</span>
            </div>
          </div>
          <RightPanel />
        </div>
      </section>
    </main>
  )
}
