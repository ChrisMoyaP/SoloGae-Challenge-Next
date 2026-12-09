"use client"

import Link from "next/link"
import type { ParticipantRow } from "../../types/ParticipantsRow"
import { calcWinrate } from "../../utils/CalcWinrate"
import { ROLE_LABEL, ROLE_ORDER } from "../../constants/roles"
import { buildOpggUrl } from "../../utils/OpGG"
import { calcRankValue } from "../../utils/calcRankValue"
import { buildPlayerUrl, formatTierEs, getTierEmblemUrl } from "../../utils/playerUrl"
import { useFavoritePlayers } from "../../hooks/useFavoritePlayers"
import dynamic from "next/dynamic"
// RF-52: el detalle solo se usa al expandir una fila; se carga bajo demanda.
const RowDetail = dynamic(() => import("./RowDetail"), {
  loading: () => <div className="row-detail-loading">Cargando detalle…</div>,
})
import "./styles.css"
import { Fragment, useEffect, useMemo } from "react"
import FallbackImage from "@/components/FallbackImage"
import { leaderboardAdminFlags, prizeIneligibilityReason } from "@/lib/eligibility"
import { useRankingUiStore, type SortKey } from "@/stores/useRankingUiStore"
import { PLATFORMS, platformLabel, resolvePlatform as resolvePlatformSafe } from "@/constants/regions"
import {
  availableRegions,
  computeGlobalPositions,
  matchesRegionFilter,
  participantKey,
} from "@/utils/rankingPositions"

interface Props {
  rows: ParticipantRow[]
  loading?: boolean
  onReload?: () => void
  onSelectPlayer?: (gameName: string, tagLine: string) => void
}

const TIER_FILTERS = [
  { value: "", label: "Todos los rangos" },
  { value: "CHALLENGER", label: "Challenger" },
  { value: "GRANDMASTER", label: "Gran Maestro" },
  { value: "MASTER", label: "Maestro" },
  { value: "DIAMOND", label: "Diamante" },
  { value: "EMERALD", label: "Esmeralda" },
  { value: "PLATINUM", label: "Platino" },
  { value: "GOLD", label: "Oro" },
  { value: "SILVER", label: "Plata" },
  { value: "BRONZE", label: "Bronce" },
  { value: "IRON", label: "Hierro" },
]

const ParticipantsTable = ({
  rows,
  loading,
  onReload,
  onSelectPlayer,
}: Props) => {
  const {
    sortKey, sortDir, search, tierFilter, regionFilter, roleFilter, onlyFavorites, onlyInGame, expandedKey,
    setSort, setSearch, setTierFilter, setRegionFilter, setRoleFilter, setOnlyFavorites, setOnlyInGame, setExpandedKey,
  } = useRankingUiStore()
  const { favorites, toggleFavorite } = useFavoritePlayers()

  useEffect(() => {
    if (typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    const q = params.get("q")
    const t = params.get("tier")
    const r = params.get("role")
    const fav = params.get("fav")
    const live = params.get("live")
    const region = params.get("region")
    if (q) setSearch(q)
    if (region) setRegionFilter(region)
    if (t) setTierFilter(t)
    if (r) setRoleFilter(r)
    if (fav === "1") setOnlyFavorites(true)
    if (live === "1") setOnlyInGame(true)
  }, [setOnlyFavorites, setOnlyInGame, setRegionFilter, setRoleFilter, setSearch, setTierFilter])

  useEffect(() => {
    if (typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    if (search.trim()) params.set("q", search.trim())
    else params.delete("q")
    if (tierFilter) params.set("tier", tierFilter)
    else params.delete("tier")
    if (roleFilter) params.set("role", roleFilter)
    else params.delete("role")
    if (onlyFavorites) params.set("fav", "1")
    else params.delete("fav")
    if (onlyInGame) params.set("live", "1")
    else params.delete("live")
    if (regionFilter && regionFilter !== "ALL") params.set("region", regionFilter)
    else params.delete("region")

    const qs = params.toString()
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, "", nextUrl)
    }
  }, [search, tierFilter, regionFilter, roleFilter, onlyFavorites, onlyInGame])

  const renderArrow = (key: SortKey) => {
    if (sortKey !== key) return ""
    return sortDir === "asc" ? " ▲" : " ▼"
  }

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()

    return rows.filter((item) => {
      if (q) {
        const haystack =
          `${item.base.alias} ${item.base.gameName} ${item.base.tagLine}`.toLowerCase()
        if (!haystack.includes(q)) return false
      }

      if (tierFilter) {
        const currentTier = item.data.soloQ?.tier?.toUpperCase() ?? ""
        if (currentTier !== tierFilter) return false
      }

      if (!matchesRegionFilter(item, regionFilter)) return false

      if (onlyFavorites && !favorites.has(participantKey(item.base)))
        return false
      if (onlyInGame && !item.inGame) return false
      if (roleFilter && item.role !== roleFilter) return false

      return true
    })
  }, [rows, search, tierFilter, regionFilter, onlyFavorites, favorites, onlyInGame, roleFilter])

  // Posición en el ranking unificado (todas las regiones); los filtros no la cambian.
  const globalPositions = useMemo(() => computeGlobalPositions(rows), [rows])
  const regions = useMemo(() => availableRegions(rows), [rows])

  const sortedRows = useMemo(() => {
    if (!sortKey || !sortDir) return filteredRows

    const sorted = [...filteredRows]

    sorted.sort((a, b) => {
      const soloA = a.data.soloQ
      const soloB = b.data.soloQ

      let valA: number | string = 0
      let valB: number | string = 0

      switch (sortKey) {
        case "alias":
          valA = (a.base.alias ?? "").toLowerCase()
          valB = (b.base.alias ?? "").toLowerCase()
          break

        case "tier":
          valA = soloA ? calcRankValue(soloA.tier, soloA.rank, soloA.lp) : -1
          valB = soloB ? calcRankValue(soloB.tier, soloB.rank, soloB.lp) : -1
          break

        case "lp":
          valA = soloA ? soloA.lp : -1
          valB = soloB ? soloB.lp : -1
          break

        // Victorias/derrotas/WR: partidas del torneo (DB), no la temporada de Riot.
        case "wins":
          valA = a.tournament.wins
          valB = b.tournament.wins
          break

        case "losses":
          valA = a.tournament.losses
          valB = b.tournament.losses
          break

        case "games":
          valA = a.tournament.games
          valB = b.tournament.games
          break

        case "winrate":
          valA = a.tournament.games > 0 ? a.tournament.wins / a.tournament.games : -1
          valB = b.tournament.games > 0 ? b.tournament.wins / b.tournament.games : -1
          break

        case "lpToday":
          valA = a.lpToday ?? -9999
          valB = b.lpToday ?? -9999
          break
      }

      if (valA < valB) return sortDir === "asc" ? -1 : 1
      if (valA > valB) return sortDir === "asc" ? 1 : -1
      return 0
    })

    return sorted
  }, [filteredRows, sortKey, sortDir])

  return (
    <>
      <div className="participants-toolbar">
        <div className="toolbar-search-wrap">
          <svg
            className="toolbar-search-icon"
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20L16.5 16.5" strokeLinecap="round" />
          </svg>
          <input
            type="text"
            className="toolbar-search"
            placeholder="Buscar jugador..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="toolbar-select"
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
          aria-label="Filtrar por rango"
        >
          {TIER_FILTERS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <select
          className="toolbar-select"
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          aria-label="Filtrar por región"
        >
          <option value="ALL">Todas las regiones</option>
          {regions.map((p) => (
            <option key={p} value={p}>
              {PLATFORMS[p].label} ({PLATFORMS[p].name})
            </option>
          ))}
        </select>

        <select
          className="toolbar-select"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label="Filtrar por rol"
        >
          <option value="">Todos los roles</option>
          {ROLE_ORDER.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABEL[role]}
            </option>
          ))}
        </select>

        <button
          type="button"
          className={`toolbar-btn${onlyFavorites ? " active" : ""}`}
          onClick={() => setOnlyFavorites(!onlyFavorites)}
        >
          ★ Favoritos {favorites.size > 0 ? `(${favorites.size})` : ""}
        </button>

        <button
          type="button"
          className={`toolbar-btn${onlyInGame ? " active" : ""}`}
          onClick={() => setOnlyInGame(!onlyInGame)}
        >
          🎮 En partida
        </button>

        {onReload && (
          <button
            type="button"
            className={`toolbar-btn refresh-btn${loading ? " spinning" : ""}`}
            onClick={onReload}
            disabled={loading}
            title="Actualizar clasificación"
            aria-label="Actualizar clasificación"
          >
            <span className="refresh-symbol">↻</span> Actualizar
          </button>
        )}
      </div>

      <div className="participants-table-container">
        <table className="participants-table">
          <thead>
            <tr>
              <th style={{ width: 36 }}></th>
              <th style={{ width: 52 }}>#</th>
              <th onClick={() => setSort("alias")} style={{ cursor: "pointer" }}>
                Jugador{renderArrow("alias")}
              </th>
              <th>Rol</th>
              <th onClick={() => setSort("tier")} style={{ cursor: "pointer" }}>
                Rango{renderArrow("tier")}
              </th>
              <th onClick={() => setSort("lp")} style={{ cursor: "pointer" }}>
                LP{renderArrow("lp")}
              </th>
              <th onClick={() => setSort("wins")} style={{ cursor: "pointer" }}>
                Victorias{renderArrow("wins")}
              </th>
              <th onClick={() => setSort("losses")} style={{ cursor: "pointer" }}>
                Derrotas{renderArrow("losses")}
              </th>
              <th onClick={() => setSort("winrate")} style={{ cursor: "pointer" }}>
                WR{renderArrow("winrate")}
              </th>
              <th onClick={() => setSort("lpToday")} style={{ cursor: "pointer" }}>
                Tendencia{renderArrow("lpToday")}
              </th>
              <th>Racha</th>
              <th>Twitch</th>
              <th>Enlaces</th>
            </tr>
          </thead>
          {!loading && (
            <tbody>
              {sortedRows.length === 0 && (
                <tr>
                  <td
                    colSpan={13}
                    style={{
                      textAlign: "center",
                      color: "var(--text-muted)",
                      padding: "2rem 1.5rem",
                    }}
                  >
                    Ningún jugador coincide con los filtros seleccionados.
                  </td>
                </tr>
              )}
              {sortedRows.map((item) => {
                const solo = item.data.soloQ
                const riotId =
                  item.data.riotId ??
                  `${item.base.gameName}#${item.base.tagLine}`
                const key = participantKey(item.base)
                const isFavorite = favorites.has(key)
                const isExpanded = expandedKey === key
                const pos = globalPositions.get(key) ?? 0
                const playerHref = buildPlayerUrl(
                  item.base.gameName,
                  item.base.tagLine,
                )

                return (
                  <Fragment key={key}>
                    <tr
                      onClick={() => setExpandedKey(isExpanded ? null : key)}
                      className={`participant-row${pos === 1 ? " rank-top-1" : ""}`}
                    >
                      <td data-label="Fav">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleFavorite(key)
                          }}
                          aria-label={
                            isFavorite
                              ? "Quitar de favoritos"
                              : "Agregar a favoritos"
                          }
                          className={`fav-star-btn${isFavorite ? " active" : ""}`}
                        >
                          {isFavorite ? "★" : "☆"}
                        </button>
                      </td>

                      <td data-label="#">
                        <span
                          className={
                            pos === 1
                              ? "pos-badge pos-1"
                              : pos === 2
                                ? "pos-badge pos-2"
                                : pos === 3
                                  ? "pos-badge pos-3"
                                  : "pos-badge"
                          }
                          title="Posición en el ranking general"
                        >
                          {pos}
                        </span>
                        <span className="expand-caret">
                          {isExpanded ? "▾" : "▸"}
                        </span>
                      </td>

                      <td data-label="Jugador">
                        <div className="player-identity-cell">
                          <FallbackImage
                            src={getTierEmblemUrl(solo?.tier)}
                            alt={solo?.tier ?? "Unranked"}
                            className="player-row-avatar"
                          />
                          <div className="player-identity-texts">
                            <div className="player-identity-main">
                              <Link
                                href={playerHref}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  onSelectPlayer?.(
                                    item.base.gameName,
                                    item.base.tagLine,
                                  )
                                }}
                                className="player-alias-link"
                              >
                                {item.base.alias || item.base.gameName}
                              </Link>
                              {(() => {
                                // RF-92: se muestra con fines informativos, identificado como no habilitado.
                                const reason = prizeIneligibilityReason(leaderboardAdminFlags(item.base))
                                return reason ? (
                                  <span className="admin-status-badge" data-testid="admin-status" title={`${reason}: no compite por premios`}>
                                    {reason}
                                  </span>
                                ) : null
                              })()}
                              {item.inGame && (
                                <span
                                  className="in-game-badge"
                                  title="Jugando partida en vivo"
                                >
                                  🎮 En partida
                                </span>
                              )}
                            </div>
                            <span className="player-riotid-sub">
                              {riotId}
                              <span
                                className="region-chip"
                                title={PLATFORMS[resolvePlatformSafe(item.base.region)].name}
                              >
                                {platformLabel(item.base.region)}
                              </span>
                            </span>
                          </div>
                        </div>
                      </td>

                      <td data-label="Rol">
                        <span className="role-chip">
                          {item.role ? (ROLE_LABEL[item.role] ?? item.role) : "—"}
                        </span>
                      </td>

                      <td data-label="Rango">
                        {solo ? (
                          <span
                            className={`tier-tag tier-${solo.tier.toLowerCase()}`}
                          >
                            <FallbackImage
                              src={getTierEmblemUrl(solo.tier)}
                              alt={solo.tier}
                              className="tier-mini-crest"
                            />
                            {formatTierEs(solo.tier, solo.rank)}
                          </span>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>
                            Sin clasificar
                          </span>
                        )}
                      </td>

                      <td data-label="LP" className="lp-font">
                        {solo ? solo.lp.toLocaleString("es-CL") : "—"}
                      </td>

                      <td data-label="Victorias" className="wins-cell">
                        {item.tournament.wins}
                      </td>

                      <td data-label="Derrotas" className="losses-cell">
                        {item.tournament.losses}
                      </td>

                      <td data-label="WR">
                        {item.tournament.games > 0 ? (
                          <span className="wr-badge">
                            {calcWinrate(item.tournament.wins, item.tournament.losses)}%
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>

                      <td data-label="Tendencia">
                        {item.lpToday === null || item.lpToday === 0 ? (
                          <span className="trend-neutral">—</span>
                        ) : item.lpToday > 0 ? (
                          <span className="trend-up">
                            ↑ +{item.lpToday}
                          </span>
                        ) : (
                          <span className="trend-down">
                            ↓ {item.lpToday}
                          </span>
                        )}
                      </td>

                      <td data-label="Racha">
                        {item.streak.length > 0 ? (
                          <div className="streak-dots-wrap">
                            {item.streak
                              .slice()
                              .reverse()
                              .map((win, i) => (
                                <span
                                  key={i}
                                  title={win ? "Victoria" : "Derrota"}
                                  className={`streak-dot ${win ? "win" : "loss"}`}
                                />
                              ))}
                          </div>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </td>

                      <td data-label="Twitch">
                        {item.base.twitch === "RETIRADO" ? (
                          <span className="status-retired">RETIRADO</span>
                        ) : item.base.twitch ? (
                          <a
                            href={`https://twitch.tv/${item.base.twitch}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className={`twitch-pill ${item.online ? "online" : "offline"}`}
                          >
                            <span className="twitch-dot" />
                            {item.online ? "En vivo" : "Desconectado"}
                          </a>
                        ) : (
                          <span style={{ color: "var(--text-muted)", fontSize: "0.78rem" }}>
                            —
                          </span>
                        )}
                      </td>

                      <td data-label="Enlaces">
                        <div className="row-actions-cell">
                          <Link
                            href={playerHref}
                            onClick={(e) => e.stopPropagation()}
                            className="profile-mini-btn"
                          >
                            Perfil
                          </Link>
                          <a
                            href={buildOpggUrl(
                              item.base.gameName,
                              item.base.tagLine,
                              item.base.region,
                            )}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="opgg-link"
                          >
                            OP.GG
                          </a>
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr>
                        <td
                          colSpan={13}
                          style={{
                            padding: 0,
                            borderBottom: "1px solid var(--border)",
                          }}
                        >
                          <RowDetail
                            gameName={item.base.gameName}
                            tagLine={item.base.tagLine}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          )}
        </table>
      </div>

      {loading && (
        <div className="loading">
          Actualizando ranking...
        </div>
      )}
    </>
  )
}

export default ParticipantsTable
