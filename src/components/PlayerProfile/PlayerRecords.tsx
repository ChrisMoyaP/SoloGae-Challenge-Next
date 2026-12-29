"use client"

import { Skeleton, useLoading } from "@/components/Skeleton"
import FallbackImage from "@/components/FallbackImage"
import { formatEventDate } from "@/constants/events"
import { usePlayerRecordsQuery } from "@/hooks/useSharedQueries"
import type { RecordId } from "@/types/PlayerRecords"
import { getChampionImageUrl } from "@/utils/dataDragon"

const RECORDS: Record<RecordId, { label: string; format: (v: number) => string }> = {
  kills: { label: "Más asesinatos", format: String },
  assists: { label: "Más asistencias", format: String },
  damage: { label: "Más daño a campeones", format: (v) => Math.round(v).toLocaleString("es-CL") },
  cs_per_min: { label: "Mejor CS por minuto", format: (v) => v.toFixed(1) },
  duration: { label: "Partida más larga", format: (v) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, "0")}` },
}

/** Mejores marcas del participante en una sola partida del torneo. */
export default function PlayerRecords({ gameName, tagLine }: { gameName: string; tagLine: string }) {
  const { data, isError, isLoading } = usePlayerRecordsQuery(gameName, tagLine)
  const loading = useLoading(isLoading)

  return (
    <section className="sg-card" aria-label="Récords personales">
      <div className="sg-section-header">
        <h2 className="sg-prof-card-title" style={{ margin: 0 }}>Récords personales</h2>
      </div>
      {loading ? (
        <Skeleton rows={6} height="2.6rem" />
      ) : !data?.length ? (
        <p className="empty-state">
          {isError ? "No se pudieron cargar los récords." : "Aún no hay partidas registradas en el torneo."}
        </p>
      ) : (
        <>
          <div className="sg-champ-scroll" tabIndex={0} role="region" aria-label="Tabla de récords personales">
            <table className="sg-champ-table is-records" data-testid="player-records">
              <thead>
                <tr><th scope="col">Récord</th><th scope="col">Marca</th><th scope="col">Campeón</th><th scope="col">Fecha</th><th scope="col">Puesto en el torneo</th></tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id}>
                    <td>{RECORDS[r.id].label}</td>
                    <td><strong>{RECORDS[r.id].format(r.value)}</strong></td>
                    <td>
                      <div className="sg-champ-cell">
                        <FallbackImage src={getChampionImageUrl(r.championName)} alt="" className="sg-champ-img" />
                        {r.championName}
                      </div>
                    </td>
                    <td>{formatEventDate(new Date(r.ts))}</td>
                    <td><strong>{r.position}°</strong> <span className="sg-champ-of">de {r.players}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sg-champ-note">Mejor marca en una sola partida del torneo. El puesto la compara con la mejor de cada participante.</p>
        </>
      )}
    </section>
  )
}
