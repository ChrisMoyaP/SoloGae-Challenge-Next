"use client"

import { useRouter } from "next/navigation"
import PlayerProfile, { type ProfileTab } from "@/components/PlayerProfile"
import { parsePlayerSlug } from "@/utils/playerUrl"

interface Props {
  riotId: string
  initialTab?: ProfileTab
}

export default function PlayerPageClient({ riotId, initialTab }: Props) {
  const router = useRouter()
  const { gameName, tagLine } = parsePlayerSlug(riotId)

  return (
    <main className="sg-container">
      <PlayerProfile
        gameName={gameName}
        tagLine={tagLine}
        initialTab={initialTab}
        onBack={() => router.push("/ranking")}
      />
    </main>
  )
}
