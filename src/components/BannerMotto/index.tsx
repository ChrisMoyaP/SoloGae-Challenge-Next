import type { CSSProperties } from "react"
import { FEATURES } from "@/constants/features"

interface BannerMottoProps {
  /** Líneas decorativas; la última se resalta. */
  lines: string[]
  style?: CSSProperties
}

/**
 * Texto decorativo del costado derecho de los banners.
 * Con `FEATURES.bannerMotto = false` se conserva el contenedor (misma clase y
 * estilos, para no alterar la distribución) pero sin texto.
 */
export default function BannerMotto({ lines, style }: BannerMottoProps) {
  if (!FEATURES.bannerMotto) {
    return <div className="sg-hero-motto" style={style} aria-hidden="true" />
  }

  return (
    <div className="sg-hero-motto" style={style}>
      {lines.map((line, i) => {
        const isLast = i === lines.length - 1
        return isLast ? (
          <strong key={line}>{line}</strong>
        ) : (
          <span key={line}>
            {line}
            <br />
          </span>
        )
      })}
    </div>
  )
}
