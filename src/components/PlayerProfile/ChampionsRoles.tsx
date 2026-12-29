import FallbackImage from "@/components/FallbackImage"
import { ROLE_LABEL } from "@/constants/roles"
import { getChampionImageUrl } from "@/utils/dataDragon"
import { formatKda } from "@/utils/kda"
import type { PlayGroup } from "./playStats"

export const tone = (winrate: number) => (winrate < 50 ? "is-low" : "is-high")

export function Bar({ pct, className = "" }: { pct: number; className?: string }) {
  return <span className={`sg-play-bar ${className}`} aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
}

/** Campeones más jugados, versión compacta del Resumen. El detalle está en ChampionStatsTable. */
export function ChampionTable({ champions }: { champions: PlayGroup[] }) {
  const max = champions[0]?.games ?? 1
  return (
    <table className="sg-champ-table" data-testid="champion-table">
      <thead>
        <tr><th scope="col">Campeón</th><th scope="col">Partidas</th><th scope="col">Victorias</th></tr>
      </thead>
      <tbody>
        {champions.map((c) => (
          <tr key={c.name}>
            <td>
              <div className="sg-champ-cell">
                <FallbackImage src={getChampionImageUrl(c.name)} alt="" className="sg-champ-img" />
                <div>
                  <strong>{c.name}</strong>
                  <span className="sg-champ-kda" title="Promedio de asesinatos / muertes / asistencias">
                    {c.avgKills.toFixed(1)} / {c.avgDeaths.toFixed(1)} / {c.avgAssists.toFixed(1)} · {formatKda(c.kda)} KDA
                  </span>
                </div>
              </div>
            </td>
            <td><div className="sg-play-num"><Bar pct={(c.games / max) * 100} /><strong>{c.games}</strong></div></td>
            <td><div className={`sg-play-num ${tone(c.winrate)}`}><Bar pct={c.winrate} /><strong>{c.winrate}%</strong></div></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function RoleStrip({ roles }: { roles: PlayGroup[] }) {
  const total = roles.reduce((sum, r) => sum + r.games, 0)
  return (
    <ul className="sg-role-strip" data-testid="role-strip">
      {roles.map((r) => {
        const pct = (r.games / total) * 100
        return (
          <li key={r.name}>
            <div className="sg-role-head"><strong>{ROLE_LABEL[r.name] ?? r.name}</strong><span>{pct < 1 ? "<1" : Math.round(pct)}%</span></div>
            <Bar pct={pct} />
            <div className="sg-role-sub">{r.games} part. · <span className={tone(r.winrate)}>{r.winrate}% WR</span></div>
          </li>
        )
      })}
    </ul>
  )
}
