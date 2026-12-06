import { PLATFORMS, resolvePlatform } from "@/constants/regions"

/** Slug de región de OP.GG por plataforma (en minúsculas; SG2 usa "sg"). */
function opggRegion(platform: string | null | undefined): string {
  const id = resolvePlatform(platform)
  if (id === "SG2") return "sg"
  return PLATFORMS[id].label.toLowerCase()
}

/** Perfil en OP.GG. Sin región (datos anteriores a RF-02) usa LAS, como antes. */
export const buildOpggUrl = (gameName: string, tagLine: string, platform?: string | null): string => {
  const region = opggRegion(platform)
  return `https://op.gg/lol/summoners/${region}/${encodeURIComponent(gameName)}-${encodeURIComponent(tagLine)}`
}
