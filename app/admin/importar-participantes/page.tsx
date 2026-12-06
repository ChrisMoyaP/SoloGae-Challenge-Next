import type { Metadata } from "next"
import ParticipantImport from "@/components/ParticipantImport"

// RF-04: página de administración, no enlazada desde la navegación. Las operaciones se
// autorizan en la API con el secreto de administración (Bearer); la página en sí no
// contiene datos privados.
export const metadata: Metadata = {
  title: "Importar participantes | SoloGae",
  robots: { index: false, follow: false },
}

export default function ImportParticipantsPage() {
  return <ParticipantImport />
}
