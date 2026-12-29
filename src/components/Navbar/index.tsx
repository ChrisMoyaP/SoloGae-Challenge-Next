"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"
import BrandMedallion from "@/components/BrandMedallion"
import TournamentIndicators from "@/components/TournamentIndicators"
import { EDITION_ROMAN, EDITION_YEAR } from "@/constants/edition"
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
  { href: "/premios", label: "Premios", icon: "💰" },
  { href: "/reglamento", label: "Reglamento", icon: "📜" },
]

const NAV_LINKS = ALL_NAV_LINKS.filter((item) => item.enabled !== false)

export default function Navbar() {
  const pathname = usePathname()
  const router = useRouter()
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")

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
          <Link href="/" className="sg-brand" aria-label={`SoloGae ${EDITION_ROMAN} ${EDITION_YEAR}, ir al inicio`}>
            <span className="sg-brand-shield" aria-hidden="true">
              <BrandMedallion height={50} />
            </span>
            <div className="sg-brand-text">
              <span className="sg-brand-title">SOLOGAE <b>{EDITION_ROMAN}</b></span>
              <span className="sg-brand-sub">{EDITION_YEAR}</span>
            </div>
          </Link>

          {/* Desktop Navigation (Ciclo 8: sin «Comunidad»; los directos están en Inicio y Multistream) */}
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
          </nav>

          {/* Right actions */}
          <div className="sg-nav-actions">
            <TournamentIndicators />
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
      </nav>
    </>
  )
}
