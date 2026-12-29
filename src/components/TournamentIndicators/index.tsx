"use client"

import { SkeletonText } from "@/components/Skeleton"
import Link from "next/link"
import { useEffect, useState } from "react"
import { formatClp } from "@/constants/edition"
import { formatEventRange, getEventConfig, getEventPhase, type EventConfig, type EventPhase } from "@/constants/events"
import { usePrizeDistribution } from "@/hooks/usePrizeDistribution"
import "./styles.css"

const pad = (n: number) => String(n).padStart(2, "0")

const LABEL: Record<EventPhase, string> = { before: "Comienza en", active: "Termina en", finished: "Torneo" }

/** "17d 04h 19m" hasta el inicio o el fin según la fase; se calcula solo con el reloj local. */
export function tournamentTimer(nowMs: number, cfg: EventConfig): { phase: EventPhase; text: string } {
  const phase = getEventPhase(nowMs, cfg)
  if (phase === "finished") return { phase, text: "Finalizado" }
  const min = Math.floor(((phase === "before" ? cfg.start : cfg.end).getTime() - nowMs) / 60_000)
  if (min < 1) return { phase, text: "< 1 min" }
  return { phase, text: `${Math.floor(min / 1440)}d ${pad(Math.floor(min / 60) % 24)}h ${pad(min % 60)}m` }
}

/** RF-03 (ciclo 10) — Pozo y contador compactos de la barra superior. */
export default function TournamentIndicators() {
  const cfg = getEventConfig()
  const { distribution, basis, loading } = usePrizeDistribution()
  // null hasta montar: el HTML prerenderizado no depende de la hora del servidor.
  const [nowMs, setNowMs] = useState<number | null>(null)

  useEffect(() => {
    const tick = () => setNowMs(Date.now())
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  const timer = nowMs === null ? null : tournamentTimer(nowMs, cfg)
  const poolLabel = basis === "frozen" ? "Pozo" : "Pozo estimado"

  return (
    <div className="sg-indicators" data-testid="tournament-indicators">
      <Link href="/premios" className="sg-indicator sg-indicator--pool" title={basis === "frozen" ? "Pozo definitivo · Ver premios" : "Pozo estimado · Ver premios"}>
        <span className="sg-indicator-label">{poolLabel}</span>
        <span className="sg-indicator-value">{loading ? <SkeletonText width="6ch" /> : <>{formatClp(distribution.total)}<span className="sg-indicator-unit"> CLP</span></>}</span>
      </Link>
      <span className="sg-indicator" title={`${formatEventRange(cfg)} (hora de Chile)`} data-testid="tournament-timer">
        <span className="sg-indicator-label">{timer ? LABEL[timer.phase] : "\u00a0"}</span>
        <span className="sg-indicator-value">{timer?.text ?? "—"}</span>
      </span>
    </div>
  )
}
