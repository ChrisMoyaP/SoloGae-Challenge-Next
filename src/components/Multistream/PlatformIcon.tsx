import { PLATFORM_LABEL, type StreamPlatform } from "@/lib/streams/streamUrl"

/**
 * Ciclo 8 (RF-MS-13) — Marca de cada plataforma (SVG propio y simplificado, en los colores de marca
 * publicados por cada una). Si la organización necesita los logotipos oficiales exactos, se reemplazan
 * aquí siguiendo las guías de marca de Twitch, Kick y YouTube.
 */
export default function PlatformIcon({ platform, size = 16 }: { platform: StreamPlatform; size?: number }) {
  const label = PLATFORM_LABEL[platform]
  const common = { width: size, height: size, viewBox: "0 0 24 24", role: "img", "aria-label": label, className: `sg-platform-icon sg-platform-${platform}` } as const
  if (platform === "twitch") {
    return (
      <svg {...common}>
        <path fill="#9146FF" d="M4.3 2 2.5 6.6v13.1h4.6V22h2.6l2.3-2.3h3.6L20.6 15V2H4.3Zm14.6 12.1-2.8 2.9h-4.6l-2.4 2.4V17H5.5V3.7h13.4v10.4Z" />
        <path fill="#9146FF" d="M15.5 7h1.7v5h-1.7zM10.9 7h1.7v5h-1.7z" />
      </svg>
    )
  }
  if (platform === "kick") {
    return (
      <svg {...common}>
        <rect width="24" height="24" rx="5" fill="#53FC18" />
        <path fill="#0B0E0F" d="M6 5h4v4h2V7h2V5h4v6h-2v2h2v6h-4v-2h-2v-2h-2v4H6V5Z" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <rect x="1" y="4.5" width="22" height="15" rx="4.5" fill="#FF0033" />
      <path fill="#FFFFFF" d="m10 8.8 5.6 3.2-5.6 3.2V8.8Z" />
    </svg>
  )
}
