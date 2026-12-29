import PlayerPageClient from "./PlayerPageClient"

interface PageProps {
  params: Promise<{ riotId: string }>
  searchParams: Promise<{ tab?: string | string[] }>
}

export default async function PlayerPage({ params, searchParams }: PageProps) {
  const { riotId } = await params
  const { tab } = await searchParams

  return <PlayerPageClient riotId={riotId} initialTab={tab === "historial" ? "historial" : undefined} />
}
