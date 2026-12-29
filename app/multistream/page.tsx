import type { Metadata } from "next"
import Multistream from "@/components/Multistream"

export const metadata: Metadata = {
  title: "Multistream | SoloGae",
  description: "Transmisiones en directo de los participantes de SoloGae (Twitch, Kick y YouTube) en una sola pantalla.",
}

/** Clave de transmisión válida (`plataforma:canal`); cualquier otro valor se ignora. */
const KEY_RE = /^(twitch|kick|youtube):[@A-Za-z0-9_.-]{2,40}$/

/** Ciclo 8 (RF-MS-01) — Página Multistream. `?principal=` llega desde «Modo Cine» de Inicio. */
export default async function MultistreamPage({ searchParams }: { searchParams: Promise<{ principal?: string | string[] }> }) {
  const raw = (await searchParams).principal
  const principal = typeof raw === "string" && KEY_RE.test(raw) ? raw : null
  return (
    <main className="sg-multistream-page">
      <Multistream initialPrimary={principal} />
    </main>
  )
}
