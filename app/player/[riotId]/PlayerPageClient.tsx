"use client"

import { useRouter } from "next/navigation"
import PlayerProfile, { type ProfileTab } from "@/components/PlayerProfile"
import { LoadingGroup } from "@/components/Skeleton"
import ProfileSkeleton from "@/components/PlayerProfile/ProfileSkeleton"
import { parsePlayerSlug } from "@/utils/playerUrl"

interface Props {
  riotId: string
  initialTab?: ProfileTab
}

export default function PlayerPageClient({ riotId, initialTab }: Props) {
  const router = useRouter()
  const { gameName, tagLine } = parsePlayerSlug(riotId)

  const back = () => router.push("/ranking")

  return (
    <main className="sg-container">
      <LoadingGroup key={riotId} fallback={<ProfileSkeleton onBack={back} />}>
        <PlayerProfile gameName={gameName} tagLine={tagLine} initialTab={initialTab} onBack={back} />
      </LoadingGroup>
    </main>
  )
}
