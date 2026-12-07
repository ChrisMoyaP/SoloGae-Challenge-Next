import type { Metadata } from "next"
import { Inter, Rajdhani } from "next/font/google"
import Navbar from "@/components/Navbar"
import Footer from "@/components/Footer"
import AppQueryProvider from "@/components/AppQueryProvider"
import "./globals.css"
import { getEventConfig } from "@/constants/events"
import { isMockServerEnabled } from "@/mock/guard"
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
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // RF-84/88: solo en `pnpm dev:mock` (nunca en producción; ver src/mock/guard.ts).
  const mock = isMockServerEnabled()
  return (
    <html lang="es" className={`${inter.variable} ${rajdhani.variable}`}>
      <head>
        <link rel="icon" href="/favicon.ico" />
        {mock && <MockHead />}
      </head>
      <body>
        <AppQueryProvider>
          <Navbar />
          <div className="sg-app-shell">{children}</div>
          <Footer />
          {mock && <MockPanelLoader />}
        </AppQueryProvider>
      </body>
    </html>
  )
}
