import { Skeleton } from "@/components/Skeleton"

/** Forma del perfil (encabezado, pestañas y tarjetas) mientras llegan todos sus datos. */
export default function ProfileSkeleton({ onBack }: { onBack: () => void }) {
  return (
    <div className="player-page" data-testid="profile-skeleton">
      <button onClick={onBack} className="back-link">← Volver a la clasificación</button>
      <Skeleton height="190px" />
      <Skeleton height="2.8rem" />
      <section className="sg-prof-top-grid">
        {[0, 1, 2].map((i) => <div key={i} className="sg-card"><Skeleton height="213px" /></div>)}
      </section>
      <section className="sg-prof-mid-grid">
        {[0, 1].map((i) => <div key={i} className="sg-card"><Skeleton height="292px" /></div>)}
      </section>
      <div className="sg-card"><Skeleton height="92px" /></div>
      <div className="sg-card"><Skeleton rows={3} height="4rem" /></div>
    </div>
  )
}
