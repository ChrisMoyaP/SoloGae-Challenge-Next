/**
 * RF-74 — Televisor durmiendo (SVG propio, sin recursos externos).
 * Las "Z" flotan con CSS; con prefers-reduced-motion quedan estáticas.
 */
export default function SleepingTv({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 220 180"
      role="img"
      aria-label="Televisor durmiendo"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Antenas */}
      <path d="M92 34 L72 10 M118 34 L140 8" stroke="var(--text-muted)" strokeWidth="4" strokeLinecap="round" fill="none" />
      <circle cx="72" cy="10" r="5" fill="var(--bronze)" />
      <circle cx="140" cy="8" r="5" fill="var(--accent)" />

      {/* Cuerpo */}
      <rect x="22" y="34" width="166" height="118" rx="20" fill="var(--bg3)" stroke="var(--border)" strokeWidth="3" />
      <rect x="38" y="48" width="112" height="90" rx="12" fill="var(--bg1)" stroke="var(--border)" strokeWidth="2" />
      {/* Brillo de pantalla */}
      <path d="M48 60 Q60 54 74 56" stroke="color-mix(in srgb, var(--text) 12%, transparent)" strokeWidth="4" strokeLinecap="round" fill="none" />

      {/* Cara dormida */}
      <path d="M66 90 Q74 97 82 90" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M106 90 Q114 97 122 90" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" fill="none" />
      <ellipse cx="94" cy="114" rx="7" ry="5" fill="var(--accent)" opacity="0.65" />
      <circle cx="60" cy="104" r="6" fill="var(--loss)" opacity="0.25" />
      <circle cx="128" cy="104" r="6" fill="var(--loss)" opacity="0.25" />

      {/* Perillas */}
      <circle cx="170" cy="70" r="7" fill="var(--bg2)" stroke="var(--border)" strokeWidth="2" />
      <circle cx="170" cy="94" r="7" fill="var(--bg2)" stroke="var(--border)" strokeWidth="2" />
      <rect x="163" y="114" width="14" height="4" rx="2" fill="var(--border)" />
      <rect x="163" y="122" width="14" height="4" rx="2" fill="var(--border)" />

      {/* Patas */}
      <path d="M60 152 L50 170 M150 152 L160 170" stroke="var(--text-muted)" strokeWidth="5" strokeLinecap="round" />

      {/* ZZZ */}
      <g fill="var(--text)" fontFamily="var(--font-display), sans-serif" fontWeight="800" aria-hidden="true">
        <text className="hs-z hs-z1" x="150" y="44" fontSize="16">z</text>
        <text className="hs-z hs-z2" x="166" y="30" fontSize="21">z</text>
        <text className="hs-z hs-z3" x="184" y="14" fontSize="26">Z</text>
      </g>
    </svg>
  )
}
