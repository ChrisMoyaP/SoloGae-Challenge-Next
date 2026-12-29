/** Escudo de la marca SoloGae (compartido por Navbar y Footer). */
export default function BrandShield({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={Math.round((size * 28) / 26)}
      viewBox="0 0 26 28"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M13 1L2 5.5V13.8C2 20.6 6.7 26.5 13 28C19.3 26.5 24 20.6 24 13.8V5.5L13 1Z"
        stroke="var(--c-gold)"
        strokeWidth="2"
        fill="var(--c-steel)"
      />
      <path d="M9 9.5L13 6.5L17 9.5V18.5L13 21.5L9 18.5V9.5Z" fill="var(--c-turquoise)" />
    </svg>
  )
}
