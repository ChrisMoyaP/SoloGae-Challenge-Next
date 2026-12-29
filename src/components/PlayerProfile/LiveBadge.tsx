"use client"

import PlatformIcon from "@/components/Multistream/PlatformIcon"
import { useTwitchLiveQuery } from "@/hooks/useSharedQueries"
import { PLATFORM_LABEL, streamKey, type StreamChannel } from "@/lib/streams/streamUrl"

/**
 * Ciclo 8 — Insignia «En vivo» y enlace al canal (Twitch, Kick o YouTube). Reutiliza la consulta
 * compartida de transmisiones (/api/twitch/live, con caché): no hace consultas por participante.
 */
export default function LiveBadge({ channel }: { channel: StreamChannel }) {
  const live = useTwitchLiveQuery()
  const key = streamKey(channel.platform, channel.channel)
  const online = live.data?.streamers.some((s) => s.key === key) ?? false
  const label = PLATFORM_LABEL[channel.platform]
  const shortUrl = channel.url.replace(/^https:\/\/(www\.)?/, "")

  return (
    <a
      href={channel.url}
      target="_blank"
      rel="noopener noreferrer"
      className="live-badge"
      data-testid="profile-live-badge"
      data-online={online}
      aria-label={online ? `En vivo en ${label}: abrir el canal` : `Canal de ${label}: ${shortUrl}`}
      style={{ color: online ? "var(--live)" : "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
    >
      <PlatformIcon platform={channel.platform} size={14} />
      {online ? `🔴 EN VIVO · ${label}` : shortUrl}
    </a>
  )
}
