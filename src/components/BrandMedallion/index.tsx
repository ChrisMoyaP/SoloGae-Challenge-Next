/** Mascota de SoloGae en su medallón de bronce; la pluma sobresale del aro (Navbar y Footer). */
export default function BrandMedallion({ height }: { height: number }) {
  return (
    <svg width={Math.round((height * 484) / 594)} height={height} viewBox="-10 0 484 594" aria-hidden="true">
      <defs>
        <radialGradient id="brand-bg" cx=".5" cy=".3" r=".75">
          <stop stopColor="#1FA3A3" />
          <stop offset="1" stopColor="#0A343B" />
        </radialGradient>
        <linearGradient id="brand-ring" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#F0CF8E" />
          <stop offset=".5" stopColor="#9A7038" />
          <stop offset="1" stopColor="#D9B06A" />
        </linearGradient>
      </defs>
      <circle cx="232" cy="352" r="230" fill="url(#brand-bg)" stroke="#1C1207" strokeWidth="24" />
      <circle cx="232" cy="352" r="228" fill="none" stroke="url(#brand-ring)" strokeWidth="18" />
      <image href="/images/classic/mascota.webp" x="0" y="14" width="464" height="570" />
    </svg>
  )
}
