import type { Metadata } from "next"
import { Cinzel, Faustina, Roboto } from "next/font/google"
import EventGate from "@/components/EventGate"
import Footer from "@/components/Footer"
import AppQueryProvider from "@/components/AppQueryProvider"
import "./classic.css"
import "./globals.css"
import { getEventConfig, getEventPhase } from "@/constants/events"
import { isDemoMode, isMockServerEnabled } from "@/mock/guard"
import { demoClockBootstrapScript } from "@/mock/demo"
import DemoBadge from "@/components/DemoBadge"
import MockHead from "@/mock/client/MockHead"
import MockPanelLoader from "@/mock/client/MockPanelLoader"

// Classic (todas OFL/Apache): Roboto en textos y cifras, Faustina en títulos y Cinzel en el logotipo y encabezados.
const roboto = Roboto({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
})

const faustina = Faustina({
  subsets: ["latin"],
  variable: "--font-title",
  display: "swap",
})

const cinzel = Cinzel({
  subsets: ["latin"],
  variable: "--font-brand",
  display: "swap",
})

const event = getEventConfig()

// Las páginas estáticas se regeneran cada minuto para que su HTML corresponda a la fase vigente (EventGate).
export const revalidate = 60

export const metadata: Metadata = {
  title: event.name,
  description: `Ranking, estadísticas y partidas de los participantes de ${event.name}.`,
  // RF-101: el sitio DEMO no se indexa.
  ...(isDemoMode() ? { robots: { index: false, follow: false, nocache: true } } : {}),
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // RF-84/88: solo en `pnpm dev:mock` (nunca en producción; ver src/mock/guard.ts).
  const mock = isMockServerEnabled()
  // RF-101: DEMO (DEMO_MODE=true): mismo reloj que el servidor e indicador; sin panel de simulación.
  const demo = !mock && isDemoMode()
  return (
    <html lang="es" className={`${roboto.variable} ${faustina.variable} ${cinzel.variable}`}>
      <head>
        <link rel="icon" href="/favicon.ico" />
        {mock && <MockHead />}
        {demo && <script id="sologae-demo-clock" dangerouslySetInnerHTML={{ __html: demoClockBootstrapScript(event.start.getTime()) }} />}
      </head>
      <body>
        <AppQueryProvider>
          {/* Ciclo 9: revisión local con datos reales (scripts/review-local.mjs); nunca en Vercel. */}
          {process.env.NEXT_PUBLIC_SOLOGAE_REVIEW === "1" && (
            <div className="sg-review-banner" role="status" data-testid="review-banner">
              PRUEBA LOCAL CON DATOS REALES · no son resultados oficiales de SoloGae 2 (comienza el 15-ene-2027 a las 21:00)
            </div>
          )}
          <EventGate initialPhase={getEventPhase(Date.now(), event)}>{children}</EventGate>
          <Footer />
          {mock && <MockPanelLoader />}
          {demo && <DemoBadge />}
        </AppQueryProvider>
      </body>
    </html>
  )
}
