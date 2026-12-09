import type { MockOverlay } from "../../../mocks/types"
import { getEventConfig } from "@/constants/events"
import { setSimNow, world } from "./store"

/**
 * RF-86 — Escenarios rápidos. Cada uno fija la fecha simulada (congelada para que los resultados
 * sean reproducibles) y los escenarios de datos; no modifica reglas ni fechas reales del torneo.
 */
export interface MockScenario {
  id: string
  label: string
  description: string
  /** Momento simulado a partir del inicio/fin configurados. */
  at: (start: number, end: number) => number
  overlays?: MockOverlay[]
  apiErrors?: boolean
}

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** Instante del día N del torneo (1 = primer día) a la hora indicada (hora de Chile). */
const day = (n: number, hour: number) => (start: number) => start + (n - 1) * DAY + hour * HOUR

export const MOCK_SCENARIOS: MockScenario[] = [
  { id: "soon", label: "Próximamente", description: "Tres días antes del inicio: cuenta regresiva y sin partidas.", at: (start) => start - 3 * DAY + 15 * HOUR },
  { id: "start", label: "Inicio del torneo", description: "Día 1, 11:00: primeras partidas.", at: day(1, 11) },
  { id: "middle", label: "Mitad del torneo", description: "Día 17, 21:30.", at: day(17, 21.5) },
  { id: "lastWeek", label: "Última semana", description: "Día 27, 20:00.", at: day(27, 20) },
  { id: "lastDay", label: "Último día", description: "Día 32, 18:00.", at: (_s, end) => end - 6 * HOUR },
  { id: "finished", label: "Finalizado", description: "Un día después del cierre: resultados finales.", at: (_s, end) => end + DAY },
  { id: "constantTie", label: "Empate en El Constante", description: "Finalizado; Constante Fiel completa el día 18 y empata con Constante Eterno (habilita el sorteo).", at: (_s, end) => end + DAY, overlays: ["constantTie"] },
  { id: "kdaTie", label: "Empate en Mejor KDA", description: "Finalizado; Kraken Azul y Kraken Rojo con KDA y partidas perfectas idénticos.", at: (_s, end) => end + DAY, overlays: ["kdaTie"] },
  { id: "streakTie", label: "Empate en Mejor Racha", description: "Finalizado; Racha Dorada y Racha Plateada con mejor racha, segunda racha y KDA de racha idénticos.", at: (_s, end) => end + DAY, overlays: ["streakTie"] },
  { id: "perseveranceFew", label: "Perseverancia: no elegibles", description: "Último día; casi todos sin partidas en los últimos 7 días (pocos elegibles).", at: (_s, end) => end - 6 * HOUR, overlays: ["perseveranceFew"] },
  // RF-126 (ciclo 5): límites exactos del periodo oficial [inicio, fin exclusivo).
  { id: "periodStart", label: "Límite: inicio exacto", description: "15-ene 00:00 (hora de Chile): primer instante válido del torneo.", at: (start) => start },
  { id: "periodLastMinute", label: "Límite: último minuto", description: "15-feb 23:59: último minuto incluido en el torneo.", at: (_s, end) => end - 60_000 },
  { id: "periodEnd", label: "Límite: fin exclusivo", description: "16-feb 00:00: el torneo ya terminó; nada desde este instante cuenta.", at: (_s, end) => end },
  { id: "allocation", label: "Asignación de premios", description: "Finalizado: el campeón general (líder también en Especialista) cede ese premio al siguiente elegible; OTP 49/50/51 y jugador variado en Especialista; suspensiones múltiples descontadas.", at: (_s, end) => end + DAY },
  { id: "noData", label: "Sin información", description: "Torneo en curso sin partidas ni snapshots.", at: day(17, 21.5), overlays: ["noData"] },
  { id: "apiErrors", label: "Errores de API", description: "Base de datos, Riot y Twitch simulados responden con error.", at: day(17, 21.5), apiErrors: true },
]

export function applyScenario(id: string): boolean {
  const scenario = MOCK_SCENARIOS.find((s) => s.id === id)
  if (!scenario) return false
  const cfg = getEventConfig()
  const s = world().state
  setSimNow(scenario.at(cfg.start.getTime(), cfg.end.getTime()), true)
  s.overlays = scenario.overlays ?? []
  s.apiErrors = scenario.apiErrors ?? false
  s.scenario = scenario.label
  return true
}
