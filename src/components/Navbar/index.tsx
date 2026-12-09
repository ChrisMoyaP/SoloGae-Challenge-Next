"use client"

import { useTwitchLiveQuery } from "@/hooks/useSharedQueries"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"
import BrandShield from "@/components/BrandShield"
import RightPanel from "@/components/RightPanel"
import { FEATURES, TOURNAMENTS_PATH } from "@/constants/features"
import "./styles.css"

const ALL_NAV_LINKS = [
  { href: "/", label: "Inicio", icon: "🏠" },
  {
    href: TOURNAMENTS_PATH,
    label: "Torneos",
    mobileLabel: "En Vivo",
    icon: "🎮",
    enabled: FEATURES.tournamentsPage,
  },
  { href: "/ranking", label: "Ranking", icon: "🏆" },
  { href: "/stats", label: "Desafíos", mobileLabel: "Desafíos", icon: "⚡" },
]

const NAV_LINKS = ALL_NAV_LINKS.filter((item) => item.enabled !== false)

export default function Navbar() {
  const pathname = usePathname()
  const router = useRouter()
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [streamsOpen, setStreamsOpen] = useState(false)
  // RF-73: misma consulta compartida que el panel de streams e Inicio (sin solicitudes duplicadas).
  const live = useTwitchLiveQuery().data
  // RF-101: un canal sin verificar (DEMO) no cuenta como "en directo".
  const liveCount = live?.status === "unverified" ? 0 : (live?.streamers.length ?? 0)

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    const q = searchQuery.trim()
    if (!q) return
    router.push(`/ranking?q=${encodeURIComponent(q)}`)
    setSearchOpen(false)
  }

  return (
    <>
      <header className="sg-navbar">
        <div className="sg-container sg-navbar-inner">
          {/* Brand */}
          <Link href="/" className="sg-brand">
            <span className="sg-brand-shield" aria-hidden="true">
              <BrandShield />
            </span>
            <div className="sg-brand-text">
              <span className="sg-brand-title">SOLOGAE</span>
              <span className="sg-brand-sub">RANKING · ESTADÍSTICAS · DESAFÍOS</span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="sg-nav-links" aria-label="Navegación principal">
            {NAV_LINKS.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname?.startsWith(item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`sg-nav-link${isActive ? " active" : ""}`}
                >
                  {item.label}
                </Link>
              )
            })}
            <button
              type="button"
              className={`sg-nav-link sg-nav-btn-link${streamsOpen ? " active" : ""}`}
              onClick={() => setStreamsOpen((v) => !v)}
            >
              Comunidad
              {liveCount > 0 && (
                <span className="sg-nav-live-pill">{liveCount}</span>
              )}
            </button>
          </nav>

          {/* Right actions */}
          <div className="sg-nav-actions">
            {searchOpen ? (
              <form onSubmit={handleSearchSubmit} className="sg-nav-search-form">
                <input
                  type="text"
                  className="sg-nav-search-input"
                  placeholder="Buscar jugador..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                />
                <button
                  type="button"
                  className="sg-icon-btn"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Cerrar búsqueda"
                >
                  ✕
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="sg-icon-btn"
                onClick={() => setSearchOpen(true)}
                aria-label="Buscar jugador"
                title="Buscar jugador"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20L16.5 16.5" strokeLinecap="round" />
                </svg>
              </button>
            )}
            {/* RF-03: login y registro deshabilitados en esta edición (sitio público de solo lectura). */}
          </div>
        </div>
      </header>

      {/* Drawer de Streams / Comunidad */}
      {streamsOpen && (
        <div
          className="sg-streams-drawer-backdrop"
          onClick={() => setStreamsOpen(false)}
        >
          <div
            className="sg-streams-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sg-streams-drawer-header">
              <div>
                <h3 className="sg-streams-drawer-title">Streams de la comunidad</h3>
                <p className="sg-streams-drawer-sub">
                  Participantes transmitiendo en Twitch
                </p>
              </div>
              <button
                type="button"
                className="sg-icon-btn"
                onClick={() => setStreamsOpen(false)}
                aria-label="Cerrar panel de streams"
              >
                ✕
              </button>
            </div>
            <RightPanel />
          </div>
        </div>
      )}

      {/* Mobile bottom navigation */}
      <nav className="sg-mobile-tabbar" aria-label="Navegación móvil">
        {NAV_LINKS.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname?.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`sg-mobile-tab${isActive ? " active" : ""}`}
            >
              <span className="sg-mobile-tab-icon">{item.icon}</span>
              <span>{item.mobileLabel ?? item.label}</span>
            </Link>
          )
        })}
        <button
          type="button"
          className={`sg-mobile-tab${streamsOpen ? " active" : ""}`}
          onClick={() => setStreamsOpen((v) => !v)}
        >
          <span className="sg-mobile-tab-icon">📺</span>
          <span>Streams {liveCount > 0 ? `(${liveCount})` : ""}</span>
        </button>
      </nav>
    </>
  )
}
