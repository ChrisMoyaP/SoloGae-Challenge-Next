"use client"

import Link from "next/link"
import { Fragment, useState } from "react"
import FallbackImage from "@/components/FallbackImage"
import { Paged } from "@/components/Pager"
import { Skeleton, useLoading } from "@/components/Skeleton"
import { useChampionStatsQuery } from "@/hooks/useSharedQueries"
import type { ChampionStanding, ChampionStats } from "@/types/ChampionStats"
import { getChampionImageUrl } from "@/utils/dataDragon"
import { formatKda } from "@/utils/kda"
import { buildPlayerUrl } from "@/utils/playerUrl"
import { Bar, tone } from "./ChampionsRoles"
import type { PlayGroup } from "./playStats"

type Row = PlayGroup & Partial<ChampionStats>
type SortKey = "name" | "games" | "winrate" | "kda" | "csPerMinute" | "goldPerMinute" | "pentaKills" | "position"

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "name", label: "Campeón" },
  { key: "games", label: "Partidas" },
  { key: "winrate", label: "Victorias" },
  { key: "kda", label: "KDA" },
  { key: "csPerMinute", label: "CS/min" },
  { key: "goldPerMinute", label: "Oro/min" },
  { key: "pentaKills", label: "Pentakills" },
  { key: "position", label: "Puesto en el torneo" },
]
/** Columnas donde lo primero es lo menor (A–Z, 1.er puesto). */
const ASC_FIRST: SortKey[] = ["name", "position"]

function compareRows(a: Row, b: Row, key: SortKey, dir: number): number {
  const x = a[key]
  const y = b[key]
  if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1 // sin dato, al final
  return dir * (typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y))
}

/** Quiénes compiten por el primer puesto con un campeón. */
function Rivals({ champion, standings, gameName, tagLine }: { champion: string; standings: ChampionStanding[]; gameName: string; tagLine: string }) {
  const me = `${gameName}#${tagLine}`.toLowerCase()
  return (
    <div className="sg-rivals" role="region" aria-label={`Puestos con ${champion}`}>
      <Paged items={standings} size={5} label={`Páginas de puestos con ${champion}`} compact>
        {(rows) => (
          <ol>
            {rows.map((r) => {
              const mine = `${r.gameName}#${r.tagLine}`.toLowerCase() === me
              return (
                <li key={`${r.gameName}#${r.tagLine}`} className={mine ? "is-me" : undefined}>
                  <strong>{r.position}°</strong>
                  <Link href={buildPlayerUrl(r.gameName, r.tagLine)}>{r.alias}</Link>
                  <span>{r.wins} {r.wins === 1 ? "victoria" : "victorias"} de {r.games}</span>
                  <span>{Math.round((r.wins / r.games) * 100)}% WR</span>
                  <span>KDA {formatKda(r.kda)}</span>
                </li>
              )
            })}
          </ol>
        )}
      </Paged>
    </div>
  )
}

/** Todos los campeones del torneo, ordenables. Partidas, victorias y KDA salen del historial ya cargado. */
export default function ChampionStatsTable({ gameName, tagLine, champions }: { gameName: string; tagLine: string; champions: PlayGroup[] }) {
  const query = useChampionStatsQuery(gameName, tagLine)
  const loading = useLoading(query.isLoading)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "games", dir: -1 })
  const [open, setOpen] = useState<string | null>(null)

  if (loading) return <Skeleton rows={Math.min(champions.length + 1, 10)} height="3rem" />

  const extras = new Map(query.data?.map((c) => [c.championName, c]))
  const rows: Row[] = champions.map((c) => ({ ...c, ...extras.get(c.name) }))
  rows.sort((a, b) => compareRows(a, b, sort.key, sort.dir) || b.games - a.games)
  const max = champions[0]?.games ?? 1

  function toggle(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: ASC_FIRST.includes(key) ? 1 : -1 }))
  }

  return (
    <>
      <div className="sg-champ-scroll" tabIndex={0} role="region" aria-label="Estadísticas por campeón">
        <table className="sg-champ-table is-full" data-testid="champion-stats">
          <thead>
            <tr>
              {COLUMNS.map((c) => {
                const active = sort.key === c.key
                return (
                  <th key={c.key} scope="col" aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                    <button type="button" className="sg-champ-sort" onClick={() => toggle(c.key)}>
                      {c.label} <span aria-hidden="true">{active ? (sort.dir === 1 ? "▲" : "▼") : "↕"}</span>
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <Fragment key={c.name}>
              <tr>
                <td>
                  <div className="sg-champ-cell">
                    <FallbackImage src={getChampionImageUrl(c.name)} alt="" className="sg-champ-img" />
                    <strong>{c.name}</strong>
                  </div>
                </td>
                <td><div className="sg-play-num"><Bar pct={(c.games / max) * 100} /><strong>{c.games}</strong></div></td>
                <td><div className={`sg-play-num ${tone(c.winrate)}`}><Bar pct={c.winrate} /><strong>{c.winrate}%</strong></div></td>
                <td>
                  <strong>{formatKda(c.kda)}</strong>
                  <span className="sg-champ-kda" title="Promedio de asesinatos / muertes / asistencias">
                    <span className="is-high">{c.avgKills.toFixed(1)}</span> / <span className="is-low">{c.avgDeaths.toFixed(1)}</span> / <span className="is-assist">{c.avgAssists.toFixed(1)}</span>
                  </span>
                </td>
                <td>{c.csPerMinute?.toFixed(1) ?? "—"}</td>
                <td>{c.goldPerMinute != null ? Math.round(c.goldPerMinute) : "—"}</td>
                <td>{c.pentaKills ?? "—"}</td>
                <td>
                  {c.position == null ? "—" : c.standings && c.standings.length > 1 ? (
                    <button type="button" className="sg-champ-rank" aria-expanded={open === c.name} title={`Ver quiénes compiten con ${c.name}`} onClick={() => setOpen(open === c.name ? null : c.name)}>
                      <strong>{c.position}°</strong> <span className="sg-champ-of">de {c.players}</span> <span aria-hidden="true">{open === c.name ? "▴" : "▾"}</span>
                    </button>
                  ) : (
                    <span title="Nadie más ha jugado este campeón en el torneo"><strong>{c.position}°</strong> <span className="sg-champ-of">de {c.players}</span></span>
                  )}
                </td>
              </tr>
              {open === c.name && c.standings && (
                <tr>
                  <td colSpan={COLUMNS.length}><Rivals champion={c.name} standings={c.standings} gameName={gameName} tagLine={tagLine} /></td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sg-champ-note">
        {query.isError && "No se pudieron cargar CS, oro, pentakills y puestos. "}
        Puesto entre los participantes que jugaron ese campeón: más victorias, luego win rate y KDA. Presiona el puesto para ver a tus rivales.
        {query.data?.some((c) => c.pentaKillsPartial) && " Hay partidas antiguas sin registro de pentakills: no se incluyen en el total."}
      </p>
    </>
  )
}
