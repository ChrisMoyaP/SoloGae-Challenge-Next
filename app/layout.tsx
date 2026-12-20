import type { Metadata } from "next"
import { Inter, Rajdhani } from "next/font/google"
import Navbar from "@/components/Navbar"
import Footer from "@/components/Footer"
import AppQueryProvider from "@/components/AppQueryProvider"
import "./globals.css"
import { getEventConfig } from "@/constants/events"
import { isDemoMode, isMockServerEnabled } from "@/mock/guard"
import { demoClockBootstrapScript } from "@/mock/demo"
import DemoBadge from "@/components/DemoBadge"
import MockHead from "@/mock/client/MockHead"
import MockPanelLoader from "@/mock/client/MockPanelLoader"

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
})

const rajdhani = Rajdhani({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
})

const event = getEventConfig()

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
    <html lang="es" className={`${inter.variable} ${rajdhani.variable}`}>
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
              PRUEBA LOCAL CON DATOS REALES · no son resultados oficiales de SoloGae 2 (comienza el 15-ene-2027)
            </div>
          )}
          <Navbar />
          <div className="sg-app-shell">{children}</div>
          <Footer />
          {mock && <MockPanelLoader />}
          {demo && <DemoBadge />}
        </AppQueryProvider>
      </body>
    </html>
  )
}
