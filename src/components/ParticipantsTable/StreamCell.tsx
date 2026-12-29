"use client"

import PlatformIcon from "@/components/Multistream/PlatformIcon"
import { PLATFORM_LABEL, streamKey, type StreamChannel } from "@/lib/streams/streamUrl"
import type { TwitchLiveResponse } from "@/types/TwitchLive"

export type StreamCellState = "live" | "offline" | "unknown"

/**
 * OBS-02 — Estado «En directo» de un canal a partir de la consulta COMPARTIDA de transmisiones
 * (/api/twitch/live, la misma de Inicio, Perfil y Multistream). Independiente de «En partida».
 * Sin respuesta, con la consulta fallida o con la plataforma en error/sin configurar → "unknown":
 * un error nunca se presenta como «Desconectado».
 */
export function streamCellState(channel: StreamChannel, live: TwitchLiveResponse | undefined): StreamCellState {
  if (!live) return "unknown"
  const key = streamKey(channel.platform, channel.channel)
  if (live.streamers.some((s) => s.key === key)) return "live"
  const platformStatus = live.platforms?.[channel.platform] ?? (live.status === "ok" ? "ok" : live.status)
  return platformStatus === "ok" ? "offline" : "unknown"
}

const LABEL: Record<StreamCellState, string> = { live: "En directo", offline: "Desconectado", unknown: "Sin datos" }

/** OBS-01 — Celda «Directos»: icono de la plataforma, estado y enlace al canal. */
export default function StreamCell({ channel, live }: { channel: StreamChannel; live: TwitchLiveResponse | undefined }) {
  const state = streamCellState(channel, live)
  const platform = PLATFORM_LABEL[channel.platform]
  return (
    <a
      href={channel.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`twitch-pill ${state === "live" ? "online" : "offline"}`}
      data-testid="ranking-stream"
      data-platform={channel.platform}
      data-state={state}
      title={state === "unknown" ? `No se pudo verificar ${platform}` : `${LABEL[state]} en ${platform}`}
      aria-label={`${LABEL[state]} en ${platform}: abrir el canal`}
    >
      <PlatformIcon platform={channel.platform} size={12} />
      {state === "live" && <span className="twitch-dot" />}
      {LABEL[state]}
    </a>
  )
}
