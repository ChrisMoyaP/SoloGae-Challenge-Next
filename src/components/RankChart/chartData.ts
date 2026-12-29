import type { PlayerIntraday, PlayerSnapshots } from "@/types/Snapshot"
import { formatTierEs } from "@/utils/playerUrl"

export type ChartPoint = Record<string, unknown> & { x: string }

const meta = (tier: string, rank: string, lp: number) => `${formatTierEs(tier, rank)} · ${lp} LP`

/** Vista diaria: un punto por día (cierre del día; el día en curso, su último valor). */
export function buildDailyData(players: readonly PlayerSnapshots[]): ChartPoint[] {
  const dates = [...new Set(players.flatMap((p) => p.snapshots.map((s) => s.date)))].sort()
  return dates.map((date) => {
    const point: ChartPoint = { x: date }
    for (const player of players) {
      const snap = player.snapshots.find((s) => s.date === date)
      if (snap) {
        point[player.alias] = snap.rankValue
        point[`${player.alias}_meta`] = meta(snap.tier, snap.rank, snap.lp)
      }
    }
    return point
  })
}

/**
 * Vista cada 30 min: un punto por franja capturada. Una franja sin captura queda sin valor
 * (la línea se corta: no se interpola). `_late` marca un dato obtenido antes de la franja.
 */
export function buildIntradayData(players: readonly PlayerIntraday[]): ChartPoint[] {
  const slots = [...new Set(players.flatMap((p) => p.points.map((s) => s.slot)))].sort()
  const bySlot = players.map((p) => new Map(p.points.map((pt) => [pt.slot, pt])))
  return slots.map((slot) => {
    const point: ChartPoint = { x: slot }
    players.forEach((player, i) => {
      const pt = bySlot[i].get(slot)
      if (!pt) return
      point[player.alias] = pt.rankValue
      point[`${player.alias}_meta`] = meta(pt.tier, pt.rank, pt.lp)
      if (Date.parse(slot) - Date.parse(pt.capturedAt) > 10 * 60_000) point[`${player.alias}_capturedAt`] = pt.capturedAt
    })
    return point
  })
}

export function chartValues(data: readonly ChartPoint[], aliases: readonly string[]): number[] {
  return data.flatMap((p) => aliases.map((a) => p[a]).filter((v): v is number => typeof v === "number"))
}

/** Agrega a cada punto los jugadores sin clasificar, a la altura de su franja (nunca con un rango). */
export function withUnranked(data: readonly ChartPoint[], aliases: readonly string[], values: readonly number[], label: string): ChartPoint[] {
  if (aliases.length === 0) return [...data]
  return data.map((p) => {
    const point: ChartPoint = { ...p }
    aliases.forEach((alias, i) => {
      point[alias] = values[i]
      point[`${alias}_meta`] = label
    })
    return point
  })
}
