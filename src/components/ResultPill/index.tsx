import { isRemake } from "@/lib/matchRules"

/** Resultado de una partida. Un remake no es victoria ni derrota, aunque Riot informe `win`: no cuenta para nada. */
export default function ResultPill({ win, duration, excused, ownRemake }: { win: boolean; duration: number | null | undefined; excused?: boolean; ownRemake?: boolean }) {
  if (ownRemake) return <span className="sg-pill-remake" title="Remake por AFK del participante: no cuenta como partida, pero corta la racha">Remake · AFK propio</span>
  if (isRemake(duration)) return <span className="sg-pill-remake" title="Partida anulada: no cuenta como victoria ni derrota">Remake</span>
  if (excused) return <span className="sg-pill-loss" title="La partida se rindió por un compañero AFK: es derrota, pero no corta la racha">Derrota · AFK aliado</span>
  return <span className={win ? "sg-pill-win" : "sg-pill-loss"}>{win ? "Victoria" : "Derrota"}</span>
}
