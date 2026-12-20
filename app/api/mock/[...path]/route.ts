import { NextRequest, NextResponse } from "next/server"
import { getEventConfig } from "@/constants/events"
import { approveClosure, ClosureError, getClosureSummary, runCapture } from "@/lib/closure/service"
import { CAPTURE_CONFIRM_GAP_MS } from "@/lib/closure/capture"
import { mockClosureRepository, resetMockClosure } from "@/mock/server/closureStore"
import { constantTiedLeaders, drawEventKey } from "@/lib/challenges"
import { runConstantDraw } from "@/lib/constantDraw"
import { isMockServerEnabled } from "@/mock/guard"
import { mockPlayerHtml, mockThumbnailSvg } from "@/mock/server/media"
import { mockOpsRepository, resetMockOps } from "@/mock/server/opsStore"
import { createRiotClient } from "@/lib/ingest/riotClient"
import { executeIngestJob, executeSnapshotJob } from "@/lib/ops/jobs"
import { approveBaseline, BaselineError, getBaselineSummary, resolveParticipantBaseline } from "@/lib/ops/baseline"
import { freezePool, PoolError } from "@/lib/ops/pool"
import { JOB_LEASE_MS } from "@/lib/ops/service"
import { buildOpsStatus } from "@/lib/ops/status"
import { leagueEntries } from "@/mock/server/fetchInterceptor"
import { applyScenario, MOCK_SCENARIOS, prepareScenarioClosure } from "@/mock/server/scenarios"
import {
  addSanction, clientState, recordDraw, resetWorld, setCompetitionStatus, setParticipantActive,
  setPrizeEligible, setSimNow, simNow, world, CONTACT_MOCK_MODES, RIOT_FAULTS, type ContactMockMode,
  type RiotFault, type TwitchMode,
} from "@/mock/server/store"
import type { JobName } from "@/types/Ops"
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

const OVERLAYS: MockOverlay[] = ["kdaTie", "streakTie", "constantTie", "noData"]
const STATUSES = ["active", "withdrawn", "suspended", "disqualified"] as const
const SANCTIONS: MockSanction["kind"][] = ["warning", "suspension", "prize_forfeit", "disqualification"]
const TWITCH_MODES: TwitchMode[] = ["live", "error", "loading"]
const JOBS: JobName[] = ["ingest", "snapshot"]

type Body = Record<string, unknown>

async function details() {
  const w = world()
  const cfg = getEventConfig()
  const repo = mockOpsRepository()
  return {
    state: clientState(w),
    scenarios: MOCK_SCENARIOS.map(({ id, label, description }) => ({ id, label, description })),
    participants: w.participants.map((p) => ({
      id: p.id, alias: p.alias, gameName: p.gameName, tagLine: p.tagLine, region: p.region, active: p.active,
      competitionStatus: p.competitionStatus, prizeEligible: p.prizeEligible,
      twitch: p.twitchUsername, scenario: p.scenario,
    })),
    sanctions: w.sanctions,
    draws: w.draws,
    streams: w.data.streams.map((s) => s.twitchUsername),
    streamPlatforms: w.data.streams.map((s) => ({ channel: s.twitchUsername, platform: s.platform ?? "twitch" })),
    failPlatforms: w.state.twitch.failPlatforms ?? [],
    // RF-C6-14: cierre simulado (mismo procedimiento que /api/admin/closure, en memoria).
    closure: await getClosureSummary(mockClosureRepository(), cfg),
    // Ciclo 7: trabajos programados, capturas, línea base y pozo simulados (en memoria).
    ops: await buildOpsStatus(repo, cfg, simNow()),
    baseline: await getBaselineSummary(repo, drawEventKey(cfg)),
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  if (!isMockServerEnabled()) return notFound()
  const [action] = (await ctx.params).path
  const qs = req.nextUrl.searchParams
  if (action === "state") return NextResponse.json(await details(), { headers: { "Cache-Control": "no-store" } })
  if (action === "player") {
    const channel = (qs.get("channel") ?? "").toLowerCase()
    if (!/^@?[a-z0-9_.-]{2,30}$/.test(channel)) return bad("Canal inválido")
    const platform = qs.get("platform") ?? "twitch"
    if (!["twitch", "kick", "youtube"].includes(platform)) return bad("Plataforma inválida")
    const live = world().data.streams.find((s) => s.twitchUsername === channel.replace(/^@/, ""))
    return new NextResponse(mockPlayerHtml(channel, live?.title ?? channel, platform), {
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
        return NextResponse.json(await details())
      case "scenario": {
        if (!applyScenario(String(body.id ?? ""))) return bad("Escenario desconocido")
        prepareScenarioClosure(String(body.id))
        resetMockOps()
        world().ingested.clear()
        return NextResponse.json(await details())
      }
      case "state":
        return patchState(body) ?? NextResponse.json(await details())
      case "admin":
        return (await adminAction(body)) ?? NextResponse.json(await details())
      case "closure":
        return (await closureAction(body)) ?? NextResponse.json(await details())
      case "ops":
        return (await opsAction(body)) ?? NextResponse.json(await details())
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
    if (typeof t.end === "string") s.twitch.ended = [...new Set([...s.twitch.ended, t.end.toLowerCase().replace(/^@/, "")])]
    // Ciclo 8: fallo independiente por plataforma (las demás siguen respondiendo).
    if (t.failPlatforms !== undefined) {
      const list = t.failPlatforms
      if (!Array.isArray(list) || list.some((x) => !["twitch", "kick", "youtube"].includes(x as string))) return bad("Plataformas inválidas")
      s.twitch.failPlatforms = [...new Set(list as string[])]
    }
  }
  if (body.contact !== undefined) {
    const c = body.contact as Body
    if (!CONTACT_MOCK_MODES.includes(c.mode as ContactMockMode)) return bad("Modo de contacto inválido")
    s.contact.mode = c.mode as ContactMockMode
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

/**
 * RF-C6-14 — Cierre simulado con la lógica real (captura contra el Riot simulado, aprobación y
 * resultados persistidos en memoria). "confirm" adelanta el reloj simulado lo necesario para la
 * segunda lectura de confirmación.
 */
async function closureAction(body: Body): Promise<NextResponse | null> {
  const repo = mockClosureRepository()
  const cfg = getEventConfig()
  try {
    switch (body.action) {
      case "capture":
        await runCapture({ repo, cfg })
        return null
      case "confirm":
        setSimNow(simNow() + CAPTURE_CONFIRM_GAP_MS + 60_000, world().state.frozen)
        world().state.scenario = "Fecha personalizada"
        await runCapture({ repo, cfg })
        return null
      case "approve":
        await approveClosure({ repo, cfg, actor: "Simulación" })
        return null
      case "reset":
        resetMockClosure()
        return null
      default:
        return bad("Acción de cierre desconocida")
    }
  } catch (err) {
    if (err instanceof ClosureError) return bad(err.message)
    throw err
  }
}

/**
 * Ciclo 7 — Trabajos programados simulados con la lógica real (lease, ingesta, snapshot, línea
 * base, pozo y alertas) sobre el Riot simulado y la memoria del proceso. Nunca se envían correos.
 */
async function opsAction(body: Body): Promise<NextResponse | null> {
  const cfg = getEventConfig()
  const repo = mockOpsRepository()
  const s = world().state
  const job = JOBS.includes(body.job as JobName) ? (body.job as JobName) : null
  try {
    switch (body.action) {
      case "run": {
        if (!job) return bad("Trabajo inválido (ingest | snapshot)")
        const now = () => simNow()
        // Sin esperas reales en la simulación; el tope de solicitudes simula el deadline de Vercel.
        const riot = createRiotClient({
          deadlineMs: Number.MAX_SAFE_INTEGER, minIntervalMs: 0, sleep: async () => {}, now: Date.now, serverRetries: 2, backoffBaseMs: 0,
          abortOnAuthError: true, maxRequests: s.jobs.requestBudget, state: { lastRequestAt: 0, history: [] },
        })
        const run = job === "ingest" ? executeIngestJob : executeSnapshotJob
        const result = await run({ cfg, source: "simulation", deadlineMs: Number.MAX_SAFE_INTEGER, repo, riot, now })
        return result.kind === "busy" ? bad("Lease ocupado: otra ejecución simulada está en curso (se omite).") : null
      }
      case "fault":
        if (!RIOT_FAULTS.includes(body.value as RiotFault)) return bad("Falla de Riot inválida")
        s.jobs.riotFault = body.value as RiotFault
        return null
      case "budget": {
        const n = body.value === null ? null : Number(body.value)
        if (n !== null && (!Number.isInteger(n) || n < 1 || n > 10_000)) return bad("Tope de solicitudes inválido")
        s.jobs.requestBudget = n
        return null
      }
      case "holdLease": {
        // Simula otra ejecución en curso (p. ej. el cron de Vercel) que tiene el lease.
        if (!job) return bad("Trabajo inválido")
        const runId = `simulacion-otra-ejecucion-${job}`
        const lease = await repo.acquireLease(job, runId, JOB_LEASE_MS)
        if (!lease) return bad("El lease ya está ocupado.")
        await repo.startRun({ runId, job, source: "vercel-cron", leaseUntil: lease.leaseUntil })
        return null
      }
      case "expireLease": {
        // Simula una ejecución interrumpida: su lease vence sin liberarse (la siguiente lo recupera).
        if (!job) return bad("Trabajo inválido")
        const current = world().ops.leases.get(job)
        if (!current) return bad("No hay lease que expirar.")
        world().ops.leases.set(job, { ...current, leaseUntilMs: simNow() - 1000 })
        for (const r of world().ops.runs) if (r.job === job && r.status === "running") r.leaseUntil = new Date(simNow() - 1000).toISOString()
        return null
      }
      case "freezePool":
        await freezePool({ repo, cfg, actor: "Simulación", nowMs: simNow() })
        return null
      case "baselineResolve": {
        const p = world().participants.find((x) => x.id === String(body.participantId ?? ""))
        if (!p) return bad("Participante no encontrado")
        // La organización revisa y registra el rango del inicio (aquí, el rango simulado actual).
        const entry = leagueEntries(p)[0]
        const soloQ = entry ? { tier: entry.tier, rank: entry.rank, lp: entry.leaguePoints, wins: entry.wins, losses: entry.losses } : null
        await resolveParticipantBaseline(repo, drawEventKey(cfg), {
          gameName: p.gameName, tagLine: p.tagLine, soloQ, evidence: String(body.evidence ?? "Revisión simulada: sin evidencia real."), actor: "Simulación",
        }, simNow())
        return null
      }
      case "baselineApprove":
        await approveBaseline(repo, drawEventKey(cfg), "Simulación", simNow())
        return null
      case "reset":
        resetMockOps()
        world().ingested.clear()
        s.jobs = { riotFault: "none", requestBudget: null }
        return null
      default:
        return bad("Acción de operación desconocida")
    }
  } catch (err) {
    if (err instanceof PoolError || err instanceof BaselineError) return bad(err.message)
    throw err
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
  if (world().closure.record?.status === "approved") return bad("El cierre ya fue aprobado: los resultados están congelados.")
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
