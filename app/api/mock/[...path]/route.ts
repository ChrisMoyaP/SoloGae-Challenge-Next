import { NextRequest, NextResponse } from "next/server"
import { getEventConfig } from "@/constants/events"
import { constantTiedLeaders, drawEventKey } from "@/lib/challenges"
import { runConstantDraw } from "@/lib/constantDraw"
import { isMockServerEnabled } from "@/mock/guard"
import { mockPlayerHtml, mockThumbnailSvg } from "@/mock/server/media"
import { applyScenario, MOCK_SCENARIOS } from "@/mock/server/scenarios"
import {
  addSanction, clientState, recordDraw, resetWorld, setCompetitionStatus, setParticipantActive,
  setPaymentConfirmed, setPrizeEligible, setSimNow, simNow, world, CONTACT_MOCK_MODES, type ContactMockMode,
  type PoolMode, type TwitchMode,
} from "@/mock/server/store"
import type { ChallengeStanding } from "@/types/Challenges"
import type { MockOverlay, MockSanction } from "../../../../mocks/types"
import { GET as getChallenges } from "../../challenges/route"

/**
 * RF-86/87/88 — API del simulador (solo `pnpm dev:mock`; en cualquier otro caso responde 404,
 * también lo bloquea el middleware). Todo cambia la memoria del proceso: nunca los JSON originales.
 */
export const dynamic = "force-dynamic"

const notFound = () => NextResponse.json({ error: "No encontrado" }, { status: 404 })
const bad = (error: string) => NextResponse.json({ error }, { status: 400 })

const OVERLAYS: MockOverlay[] = ["kdaTie", "streakTie", "constantTie", "perseveranceFew", "noData"]
const STATUSES = ["active", "withdrawn", "suspended", "disqualified"] as const
const SANCTIONS: MockSanction["kind"][] = ["warning", "suspension", "prize_forfeit", "disqualification"]
const TWITCH_MODES: TwitchMode[] = ["live", "error", "loading"]
const POOL_MODES: PoolMode[] = ["records", "estimated", "custom"]

type Body = Record<string, unknown>

function details() {
  const w = world()
  const paid = new Set(w.payments.filter((p) => p.status === "confirmed").map((p) => p.participantId))
  return {
    state: clientState(w),
    scenarios: MOCK_SCENARIOS.map(({ id, label, description }) => ({ id, label, description })),
    participants: w.participants.map((p) => ({
      id: p.id, alias: p.alias, gameName: p.gameName, tagLine: p.tagLine, region: p.region, active: p.active,
      competitionStatus: p.competitionStatus, prizeEligible: p.prizeEligible, paid: paid.has(p.id),
      twitch: p.twitchUsername, scenario: p.scenario,
    })),
    sanctions: w.sanctions,
    draws: w.draws,
    streams: w.data.streams.map((s) => s.twitchUsername),
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  if (!isMockServerEnabled()) return notFound()
  const [action] = (await ctx.params).path
  const qs = req.nextUrl.searchParams
  if (action === "state") return NextResponse.json(details(), { headers: { "Cache-Control": "no-store" } })
  if (action === "player") {
    const channel = (qs.get("channel") ?? "").toLowerCase()
    if (!/^[a-z0-9_]{2,25}$/.test(channel)) return bad("Canal inválido")
    const live = world().data.streams.find((s) => s.twitchUsername === channel)
    return new NextResponse(mockPlayerHtml(channel, live?.title ?? channel), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    })
  }
  if (action === "thumbnail") {
    const channel = (qs.get("channel") ?? "").toLowerCase()
    if (!/^[a-z0-9_]{2,25}$/.test(channel)) return bad("Canal inválido")
    return new NextResponse(mockThumbnailSvg(channel), {
      headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "no-store" },
    })
  }
  return notFound()
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  if (!isMockServerEnabled()) return notFound()
  const [action] = (await ctx.params).path
  let body: Body = {}
  try {
    const text = await req.text()
    body = text ? (JSON.parse(text) as Body) : {}
  } catch {
    return bad("JSON inválido")
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return bad("Cuerpo inválido")

  try {
    switch (action) {
      case "reset":
        resetWorld()
        return NextResponse.json(details())
      case "scenario": {
        if (!applyScenario(String(body.id ?? ""))) return bad("Escenario desconocido")
        return NextResponse.json(details())
      }
      case "state":
        return patchState(body) ?? NextResponse.json(details())
      case "admin":
        return (await adminAction(body)) ?? NextResponse.json(details())
      default:
        return notFound()
    }
  } catch (err) {
    return bad(err instanceof Error ? err.message : "Operación no válida")
  }
}

function patchState(body: Body): NextResponse | null {
  const s = world().state
  if (body.simNow !== undefined) {
    const ms = typeof body.simNow === "number" ? body.simNow : Date.parse(String(body.simNow))
    if (!Number.isFinite(ms)) return bad("Fecha simulada inválida")
    setSimNow(ms, typeof body.frozen === "boolean" ? body.frozen : undefined)
    s.scenario = "Fecha personalizada"
  } else if (typeof body.frozen === "boolean") {
    setSimNow(simNow(), body.frozen)
  }
  if (body.overlays !== undefined) {
    if (!Array.isArray(body.overlays) || body.overlays.some((o) => !OVERLAYS.includes(o as MockOverlay))) return bad("Escenario de datos inválido")
    s.overlays = [...new Set(body.overlays as MockOverlay[])]
  }
  if (typeof body.apiErrors === "boolean") s.apiErrors = body.apiErrors
  if (body.twitch !== undefined) {
    const t = body.twitch as Body
    if (t.mode !== undefined) {
      if (!TWITCH_MODES.includes(t.mode as TwitchMode)) return bad("Modo de Twitch inválido")
      s.twitch.mode = t.mode as TwitchMode
    }
    if (t.count !== undefined) {
      const n = Number(t.count)
      if (!Number.isInteger(n) || n < 0 || n > world().data.streams.length) return bad("Cantidad de streams inválida")
      s.twitch.count = n
      s.twitch.ended = []
    }
    if (typeof t.end === "string") s.twitch.ended = [...new Set([...s.twitch.ended, t.end.toLowerCase()])]
  }
  if (body.contact !== undefined) {
    const c = body.contact as Body
    if (!CONTACT_MOCK_MODES.includes(c.mode as ContactMockMode)) return bad("Modo de contacto inválido")
    s.contact.mode = c.mode as ContactMockMode
  }
  if (body.pool !== undefined) {
    const p = body.pool as Body
    if (p.mode !== undefined) {
      if (!POOL_MODES.includes(p.mode as PoolMode)) return bad("Modo de pozo inválido")
      s.pool.mode = p.mode as PoolMode
    }
    if (p.custom !== undefined) {
      const n = Number(p.custom)
      if (!Number.isInteger(n) || n < 0 || n > 500) return bad("Cantidad de pagos inválida")
      s.pool.custom = n
    }
  }
  return null
}

async function adminAction(body: Body): Promise<NextResponse | null> {
  const id = String(body.participantId ?? "")
  switch (body.action) {
    case "active":
      setParticipantActive(id, Boolean(body.value))
      return null
    case "status":
      if (!STATUSES.includes(body.value as (typeof STATUSES)[number])) return bad("Estado inválido")
      setCompetitionStatus(id, body.value as (typeof STATUSES)[number])
      return null
    case "prizeEligible":
      setPrizeEligible(id, Boolean(body.value))
      return null
    case "payment":
      setPaymentConfirmed(id, Boolean(body.value))
      return null
    case "sanction":
      if (!SANCTIONS.includes(body.kind as MockSanction["kind"])) return bad("Tipo de sanción inválido")
      addSanction(id, body.kind as MockSanction["kind"], String(body.reason ?? ""))
      return null
    case "draw":
      return constantDraw(String(body.seed ?? ""))
    default:
      return bad("Acción desconocida")
  }
}

/** Sorteo de El Constante con la lógica real (runConstantDraw) sobre los empatados actuales. */
async function constantDraw(seed: string): Promise<NextResponse | null> {
  const res = await getChallenges()
  if (!res.ok) return bad("No se pudieron calcular los desafíos")
  const data = (await res.json()) as { constant: ChallengeStanding[] }
  const tied = constantTiedLeaders(data.constant)
  if (tied.length < 2) return bad("No hay empate en el primer lugar de El Constante: no corresponde sorteo.")
  const cfg = getEventConfig()
  if (simNow() < cfg.end.getTime()) return bad("El sorteo solo se realiza al cierre del torneo (usa el escenario 'Finalizado').")
  const result = runConstantDraw(
    tied.map((t) => ({ gameName: t.gameName, tagLine: t.tagLine, alias: t.alias })),
    seed.trim() || `simulacion-${new Date(simNow()).toISOString()}`,
  )
  const ok = recordDraw({
    category: "constant", eventKey: drawEventKey(cfg), candidates: result.candidates,
    winnerGameName: result.winner.gameName, winnerTagLine: result.winner.tagLine, method: result.method,
    verification: result.digest, drawnAt: new Date(simNow()).toISOString(),
  })
  return ok ? null : bad("El sorteo ya está registrado para este torneo (restablece la simulación para repetirlo).")
}
