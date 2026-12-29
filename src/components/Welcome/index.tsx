import Link from "next/link"
import BrandMedallion from "@/components/BrandMedallion"
import Countdown from "@/components/Countdown"
import { EDITION_ROMAN, EDITION_YEAR } from "@/constants/edition"
import { EVENT_TIME_ZONE, formatEventLongDateTime, type EventConfig } from "@/constants/events"
import "./styles.css"

const weekday = (d: Date) => {
  const name = d.toLocaleDateString("es-CL", { weekday: "long", timeZone: EVENT_TIME_ZONE })
  return name[0].toUpperCase() + name.slice(1)
}

/** Portada de Inicio mientras el torneo no comienza. */
export default function Welcome({ event }: { event: EventConfig }) {
  return (
    <main className="sg-container sg-welcome">
      <section className="sg-card sg-welcome-card" data-testid="welcome">
        <BrandMedallion height={190} />
        <p className="sg-welcome-kicker">Bienvenidos a</p>
        <h1>SoloGae {EDITION_ROMAN} <span>{EDITION_YEAR}</span></h1>
        <p className="sg-welcome-lead">El desafío de SoloQ de League of Legends está por comenzar.</p>
        <Countdown start={event.start} end={event.end} />
        <dl className="sg-welcome-dates">
          {([["Inicio", event.start], ["Término", event.end]] as const).map(([label, date]) => (
            <div key={label}><dt>{label}</dt><dd>{weekday(date)} {formatEventLongDateTime(date)}</dd></div>
          ))}
        </dl>
        <p className="sg-welcome-zone">Hora de Chile</p>
        <div className="sg-welcome-actions">
          <Link href="/reglamento" className="sg-btn sg-btn-primary">Ver reglamento</Link>
          <Link href="/premios" className="sg-btn sg-btn-secondary">Ver premios</Link>
        </div>
      </section>
    </main>
  )
}
